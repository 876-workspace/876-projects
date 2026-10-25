import {
  compactDocsTemplate,
  docsCheckUnitsResultSchema,
  docsUnitKey,
  type DocsCheckUnitsInput,
  type DocsWriteUnitsInput,
  type DocsUnitKind,
  type DocsProjectProfile,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import * as repository from './docs.units.repository.js'

export function suggestedKind(path: string): DocsUnitKind {
  if (/(?:^|[/.])routes?(?:[/.]|$)/.test(path)) return 'endpoint'
  if (/(?:^|\/)components\//.test(path)) return 'component'
  if (/(?:^|\/)(?:bin|cli)(?:\/|\.)/.test(path)) return 'cli-command'
  if (/(?:^|\/)errors\.ts$/.test(path)) return 'error'
  if (/(?:^|\/)\.env\.example$/.test(path)) return 'config'
  if (/(?:^|\/)prisma\/schema(?:\/|\.)/.test(path)) return 'data-model'
  if (/(?:^|\/)api\//.test(path)) return 'endpoint'
  return 'module'
}
export function missingUnit(path: string, profile: DocsProjectProfile | null) {
  const kind = suggestedKind(path)
  const container =
    profile?.containers
      .filter((c) => c.path === '.' || path.startsWith(c.path + '/'))
      .sort((a, b) => b.path.length - a.path.length)[0]?.path ?? '.'
  const name = (
    container === '.' ? path : path.slice(container.length + 1)
  ).replace(/\.[^.\/]+$/, '')
  return { path, suggestedUnitKey: docsUnitKey(kind, container, name), kind }
}
async function scope(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenantId: tenant.id, projectId: project.id }, error: null }
}
export async function checkUnits(
  organizationId: string,
  projectRef: string,
  input: DocsCheckUnitsInput
) {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return resolved
  const state = await repository.checkState(
    resolved.data.tenantId,
    resolved.data.projectId,
    input
  )
  const covered = []
  const missing = []
  const templates: Partial<Record<DocsUnitKind, string>> = {}
  for (const path of input.paths) {
    const units = state.pages.flatMap((page) => {
      const matches = repository
        .anchors(page.sourceAnchors)
        .filter((a) => a.path === path.path)
      return matches.length
        ? [
            {
              unitKey: page.unitKey!,
              kind: page.unitKind,
              title: page.title,
              status: page.unitStatus ?? 'draft',
              stale: matches.some((a) =>
                Boolean(a.hash && path.hash && a.hash !== path.hash)
              ),
            },
          ]
        : []
    })
    if (units.length) covered.push({ path: path.path, units })
    else {
      const suggestion = missingUnit(path.path, state.profile)
      missing.push(suggestion)
      templates[suggestion.kind] = compactDocsTemplate(suggestion.kind)
    }
  }
  return {
    data: docsCheckUnitsResultSchema.parse({
      profile: state.profile,
      repoWrites: state.repoWrites,
      covered,
      missing,
      templates,
    }),
    error: null,
  }
}
export async function writeUnits(
  organizationId: string,
  projectRef: string,
  input: DocsWriteUnitsInput
) {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return resolved
  if (Buffer.byteLength(JSON.stringify(input)) > 1024 * 1024)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Units exceed the batch budget.',
      }),
    }
  try {
    return {
      data: await repository.writeBatch(
        organizationId,
        resolved.data.tenantId,
        resolved.data.projectId,
        input
      ),
      error: null,
    }
  } catch (error) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          error instanceof Error ? error.message : 'Unit batch rolled back.',
      }),
    }
  }
}
