import {
  DOCS_DEPTHS,
  DOCS_MESSAGES,
  docsProjectProfileSchema,
  resolveDocsRequirements,
  type DocsDepth,
  type DocsRequirement,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { resolveForProject } from '../preferences/index.js'
import * as tenants from '../tenants/index.js'
import { ownersForPaths, runIsFeature } from './docs.requirements.repository.js'

function parseDocsDepth(value: unknown): DocsDepth | null {
  return typeof value === 'string' &&
    (DOCS_DEPTHS as readonly string[]).includes(value)
    ? (value as DocsDepth)
    : null
}

async function resolveProjectDocsDepth(
  tenantId: string,
  projectId: string
): Promise<DocsDepth> {
  let organizationId: string | null = null
  try {
    organizationId = await tenants.resolveOrganizationId(tenantId)
  } catch {
    organizationId = null
  }
  const preferences = await resolveForProject(
    organizationId ?? tenantId,
    projectId,
    ['docs.depth']
  )
  return (
    parseDocsDepth(
      (preferences ?? []).find((preference) => preference.key === 'docs.depth')
        ?.value
    ) ?? 'standard'
  )
}

export const BRIEF_DOCS_MAX_LINES = 20

export interface BriefDocsRequirement {
  tier: DocsRequirement['tier']
  label: string
  suggestedUnitKey: string
  requires: string
  paths: string[]
}
export interface BriefDocs {
  requirements: BriefDocsRequirement[]
  /** Requirements beyond the line cap. */
  omitted: number
}

/** Literal prefix of a scope path; globs cut at their first wildcard segment, directories lose the trailing slash. */
export function scopeLiteralPrefix(scope: string): string {
  const normalized = scope.trim().replace(/\\/g, '/').replace(/^\.\//, '')
  const wildcard = normalized.search(/[*?[\]{}]/)
  const literal =
    wildcard === -1
      ? normalized
      : normalized.slice(0, Math.max(normalized.lastIndexOf('/', wildcard), 0))
  return literal.replace(/\/+$/, '')
}

/** Predicted docs requirements for a Brief's scope; never touches the filesystem. */
export async function briefDocsRequirements(
  tenantId: string,
  projectId: string,
  runId: string,
  scopePaths: readonly string[]
): Promise<BriefDocs> {
  const paths = [...new Set(scopePaths.map(scopeLiteralPrefix).filter(Boolean))]
  if (!paths.length) return { requirements: [], omitted: 0 }
  const config = await prisma.docsProjectConfig.findFirst({
    where: { tenantId, projectId },
    select: { profile: true },
  })
  const parsed = config?.profile
    ? docsProjectProfileSchema.safeParse(config.profile)
    : null
  const [owners, depth, featureIssue] = await Promise.all([
    ownersForPaths(tenantId, projectId, paths),
    resolveProjectDocsDepth(tenantId, projectId),
    runIsFeature(tenantId, runId),
  ])
  const requirements = resolveDocsRequirements({
    paths,
    depth,
    profile: parsed?.success ? parsed.data : null,
    owners: Object.fromEntries(owners.map((o) => [o.path, o.entityKey])),
    featureIssue: featureIssue ?? false,
  })
  const shown = requirements.slice(0, BRIEF_DOCS_MAX_LINES)
  return {
    requirements: shown.map((r) => ({
      tier: r.tier,
      label: r.label,
      suggestedUnitKey: r.suggestedUnitKey,
      requires: r.requires,
      paths: r.paths,
    })),
    omitted: requirements.length - shown.length,
  }
}

/** Markdown section for projects_context; at most BRIEF_DOCS_MAX_LINES requirement lines plus the remainder note. */
export function formatBriefDocs(docs: BriefDocs): string {
  if (!docs.requirements.length) return DOCS_MESSAGES.briefNone
  return [
    `## ${DOCS_MESSAGES.briefHeading}`,
    '',
    ...docs.requirements.map(
      (r) =>
        `- [${r.tier}] ${r.label} → ${r.suggestedUnitKey}: ${r.requires.replace(/\s+/g, ' ')}`
    ),
    ...(docs.omitted > 0 ? [`- … and ${docs.omitted} more`] : []),
    '',
    DOCS_MESSAGES.briefFooter,
  ].join('\n')
}
