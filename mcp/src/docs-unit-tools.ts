import { readSessionState } from '@876/agent-runtime'
import { createHash } from 'node:crypto'
import { opendir, open, realpath } from 'node:fs/promises'
import { constants } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  classifyDocsProject,
  isDocsManifest,
  docsBulkPageIdsSchema,
  docsBulkPagesResultSchema,
  docsUnitInputSchema,
  docsCheckUnitsResultSchema,
  docsWriteUnitsResultSchema,
  docsGapsResponseSchema,
  type DocsGapsResponse,
  normalizeRepositoryPath,
} from '@876/projects/contracts'
import { readCollectorEntry } from './docs-collectors.js'
import { openDocsSources, type DocsSources } from './docs-sources.js'
import { isPathWithinBriefScope } from '@876/projects/agent-authority'
import {
  workerDocsWriteCapability,
  requireReadCapability,
  requireToolCapability,
  requireWriteCapability,
} from './authorization.js'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { lenientSchema } from './lenient.js'
import { DOCS_TOOL_TEXT } from './docs-tool-text.js'
import { getCurrentSession } from './agent-session-tools.js'
import { docsRequirementLine } from './docs-requirement-line.js'
import { discoverAndPostContracts } from './discovery/post.js'
import {
  isDocsServiceOutage,
  saveDocsDraftsForRecovery,
} from './docs-drafts-recovery.js'
import { staleDocsReadWarnings } from './docs-reference-tools.js'

type CheckData = z.input<typeof docsCheckUnitsResultSchema>
type WriteData = z.input<typeof docsWriteUnitsResultSchema>
type DocsUnitInput = z.output<typeof docsUnitInputSchema>

export function formatDocsGaps(data: DocsGapsResponse): string {
  const { missing, stub, stale, incomplete, ok } = data.totals
  const lines = [
    `Depth: ${data.depth}. ${missing} missing, ${stub} stubs, ${stale} stale, ${incomplete} incomplete, ${ok} complete.`,
  ]
  for (const gap of data.gaps) {
    const entityLabel =
      gap.entityName && gap.entityName !== gap.entityKey
        ? `${gap.entityKey} (${gap.entityName})`
        : gap.entityKey
    lines.push(
      `${gap.state} ${gap.kind} ${gap.suggestedUnitKey} — ${entityLabel} — ${gap.reason}${gap.paths.length ? ` [${gap.paths.join(', ')}]` : ''}`
    )
    if (gap.state === 'incomplete' && gap.missingFields.length > 0)
      lines.push(`  missing fields: ${gap.missingFields.join(', ')}`)
  }
  if (data.unbound.length)
    lines.push(
      `Not bound to source: ${data.unbound.map((entity) => entity.entityKey).join(', ')}`
    )
  const kinds = [...new Set(data.gaps.map((gap) => gap.kind))]
  if (kinds.length) {
    lines.push('Templates:')
    for (const kind of kinds) lines.push(`${kind}: ${data.templates[kind]}`)
  }
  if (data.hasMore)
    lines.push(`More: call again with startingAfter "${data.nextCursor}".`)
  return lines.join('\n')
}

/** Compact, actionable text: counts, open requirements, rejections, then each needed template once. */
/**
 * The entity work of a check (D09): one line per required change with its
 * publication, missing fields and reason; unrelated gaps as a count that
 * never blocks (D10).
 */
export function requiredChangeLines(data: CheckData): string[] {
  const changes = data.requiredChanges ?? []
  const gaps = data.unrelatedGaps ?? { count: 0, items: [] }
  const lines = changes.map((change) => {
    const publication = change.publication.exists
      ? change.publication.slug
      : `${change.publication.slug} (not provisioned yet; docs.write provisions it)`
    const fields = change.missingFields.length
      ? `; missing ${change.missingFields.join(', ')}`
      : ''
    const done = change.satisfied ? ' [draft saved]' : ''
    return `${change.action} ${change.entityKey} in ${publication}${fields}${done}\n  ${change.reason}`
  })
  if (changes.length)
    lines.unshift(
      `Required documentation: ${changes.length} change${changes.length === 1 ? '' : 's'}${data.completionBlocked ? '; completion is blocked until each has a draft' : ''}.`
    )
  if (gaps.count)
    lines.push(
      `Unrelated gaps (do not block this change): ${gaps.count}, for example ${gaps.items
        .slice(0, 3)
        .map((gap) => gap.entityKey)
        .join(', ')}.`
    )
  return lines
}

export function formatDocsCheck(data: CheckData): string {
  const depth = data.depth ?? 'standard'
  const requirements = data.requirements ?? []
  const rejected = data.rejected ?? []
  const tiers = ['contract', 'behaviour', 'informational'] as const
  const count = (tier: string, status: string) =>
    requirements.filter((r) => r.tier === tier && r.status === status).length
  const open = requirements.filter((r) => r.status === 'open')
  const header = `docs: ${tiers
    .map((t) => `${t} ${count(t, 'open')} open`)
    .join(
      ', '
    )}; ${requirements.filter((r) => r.status === 'satisfied').length} satisfied, ${requirements.filter((r) => r.status === 'no-impact').length} no-impact; repoWrites=${data.repoWrites}`
  const templateKinds = new Set(open.map((r) => r.kind))
  // Each template carries the shared checklist; print every block once (D09).
  const seenBlocks = new Set<string>()
  const templates = Object.entries(data.templates)
    .filter(
      ([kind]) => templateKinds.size === 0 || templateKinds.has(kind as never)
    )
    .map(([, text]) =>
      (text ?? '')
        .split('\n\n')
        .filter((block) => {
          if (seenBlocks.has(block)) return false
          seenBlocks.add(block)
          return true
        })
        .join('\n\n')
    )
  const decisionLines: string[] = []
  for (const entry of data.decisions ?? []) {
    if (entry.decisions && entry.decisions.length > 0) {
      const labels = entry.decisions.map((d) => {
        const idPart =
          d.displayId !== null && d.displayId !== undefined ? d.displayId : d.id
        const prefix = d.planKey ? `${d.planKey}/${idPart}` : idPart
        return `${prefix} ${d.title} [${d.status}]`
      })
      decisionLines.push(`Decisions for ${entry.path}: ${labels.join(', ')}`)
    }
  }
  const staleLines: string[] = []
  for (const stale of data.staleFromDecisions ?? []) {
    staleLines.push(
      `Possibly stale because a Decision changed: ${stale.title} (${stale.pageId}). Review it against ${(stale.labels ?? []).join(', ')}.`
    )
  }
  return [
    `Depth: ${depth}. Gate: ${data.gate ?? 'off'}.`,
    header,
    ...data.covered.flatMap((entry) =>
      entry.units.map(
        (unit) =>
          `${unit.unitKey}: ${unit.publishedRevisionId ? `published (revision ${unit.publishedRevisionId})` : 'not published'}${unit.pendingRevisionId ? `; awaiting approval (revision ${unit.pendingRevisionId}; someone who maintains Docs approves in Maintain)` : ''} (page ${unit.pageId})`
      )
    ),
    ...open.map((r) => {
      const stateSuffix =
        r.state === 'incomplete'
          ? r.missingFields?.length
            ? ` (incomplete: missing ${r.missingFields.join(', ')})`
            : ' (incomplete)'
          : ''
      return `[${r.tier}] ${r.label}${stateSuffix} → ${r.suggestedUnitKey} (${r.paths.join(', ')})\n  ${r.requires}`
    }),
    ...requiredChangeLines(data),
    ...rejected.map((r) => `rejected ${r.path}: ${r.message}`),
    ...templates,
    ...decisionLines,
    ...staleLines,
    ...(data.releaseNotices ?? []).map((n) => n.message),
  ].join('\n')
}

type WriteFinding = NonNullable<
  WriteData['published'][number]['findings']
>[number]

/** One finding per line under its unit: severity, rule, section, message and fix (D09). */
function findingLines(findings: readonly WriteFinding[] | undefined): string[] {
  return [...(findings ?? [])]
    .filter((finding) => finding.ruleId !== 'DW-03')
    .sort(
      (a, b) => Number(a.severity !== 'error') - Number(b.severity !== 'error')
    )
    .map(
      (finding) =>
        `  ${finding.severity} ${finding.ruleId} ${finding.section}: ${finding.message} Fix: ${finding.fixHint}`
    )
}

export function formatDocsWrite(data: WriteData): string {
  const depth = data.depth ?? 'standard'
  const approval =
    data.approvalEnabled ??
    data.published.some((unit) => unit.status === 'awaiting-approval')
  const drafts =
    data.published.length > 0 &&
    data.published.every((unit) => unit.status === 'draft')
  const lines = [
    drafts
      ? `Saved ${data.published.length} pages as Run drafts. They publish after the pull request merges and the Run is finalized.`
      : approval
        ? `Saved ${data.published.length} pages for approval. Readers see them after someone who maintains Docs approves them in Maintain.`
        : `Published ${data.published.length} pages.`,
    ...data.published.map(
      (u) =>
        `${u.unitKey} ${u.status} (page ${u.pageId}, revision ${u.revisionId})`
    ),
  ]
  for (const error of data.errors ?? []) {
    lines.push(`${error.unitKey}: ${error.code} — ${error.message}`)
    lines.push(...findingLines(error.findings))
    if (error.escalation) lines.push(error.escalation)
  }
  for (const u of data.published) {
    if (u.missingFields && u.missingFields.length > 0) {
      lines.push(
        `${u.unitKey}: missing fields required at depth ${depth}: ${u.missingFields.join(', ')}. The requirement stays open until they are filled.`
      )
    }
    const warnings = findingLines(u.findings)
    if (warnings.length > 0) lines.push(`${u.unitKey}:`, ...warnings)
  }
  return lines.join('\n')
}

function currentExecutionId(config: Config): string | undefined {
  return (
    config.principal?.grant.executionId ||
    process.env.PROJECTS_EXECUTION_ID ||
    getCurrentSession() ||
    undefined
  )
}

async function resolveRunId(
  client: ProjectsOperatorClient,
  config: Config,
  explicit: string | undefined
): Promise<string | undefined> {
  if (explicit) return explicit
  const fromEnv = process.env.PROJECTS_RUN_ID?.trim()
  if (fromEnv) return fromEnv
  const executionId = currentExecutionId(config)
  if (!executionId) return undefined
  try {
    const session = await readSessionState(
      client.agentSessions,
      config.organizationId,
      executionId
    )
    return session.error ? undefined : session.data.runId
  } catch {
    return undefined
  }
}

export function docsContentHash(content: string): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 16)
}
/** Hash only: environment/config values and source bodies never leave the process. */
export async function docsPathHash(
  directory: string,
  path: string
): Promise<string> {
  normalizeRepositoryPath(path)
  const root = await realpath(directory)
  const target = await realpath(resolve(root, path))
  const scoped = relative(root, target)
  if (scoped.startsWith('..') || scoped.startsWith('/'))
    throw new Error('Docs path must remain inside the workspace.')
  const file = await open(
    resolve(root, path),
    constants.O_RDONLY | constants.O_NOFOLLOW
  )
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > 1048576)
      throw new Error('Docs hash input must be a regular file under 1 MB.')
    const buffer = Buffer.alloc(1048577)
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0)
    if (bytesRead > 1048576) throw new Error('Docs hash input exceeds 1 MB.')
    return createHash('sha256')
      .update(buffer.subarray(0, bytesRead))
      .digest('hex')
      .slice(0, 16)
  } finally {
    await file.close()
  }
}
/** Canonical object ordering makes the idempotency key independent of JSON key order. */
export function docsUnitsBatchId(value: unknown): string {
  const canonical = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canonical)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, item]) => [k, canonical(item)])
          )
        : v
  return `units-${createHash('sha256')
    .update(JSON.stringify(canonical(value)))
    .digest('hex')}`
}
const skip = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'vendor',
  'target',
])
export async function docsManifestFiles(
  directory: string
): Promise<{ path: string; content: string }[]> {
  const files: { path: string; content: string }[] = []
  let entries = 0
  async function walk(path: string, depth: number) {
    const dir = await opendir(join(directory, path))
    for await (const entry of dir) {
      if (++entries > 10000)
        throw new Error('Manifest discovery exceeds 10000 entries.')
      const relative = path ? `${path}/${entry.name}` : entry.name
      if (entry.isDirectory() && depth < 3 && !skip.has(entry.name))
        await walk(relative, depth + 1)
      else if (entry.isFile() && isDocsManifest(relative)) {
        if (files.length >= 200)
          throw new Error('Manifest discovery exceeds 200 manifests.')
        files.push({
          path: relative,
          content: await readCollectorEntry(directory, relative, 65536),
        })
      }
    }
  }
  await walk('', 0)
  return files.sort((a, b) => a.path.localeCompare(b.path))
}
export function registerDocsUnitTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  const knownProfiles = new Set<string>()
  server.registerTool(
    'docs_gap.list',
    {
      outputSchema: docsGapsResponseSchema,
      description: DOCS_TOOL_TEXT.docsGaps.description,
      inputSchema: lenientSchema(
        z.strictObject({
          projectId: z
            .string()
            .trim()
            .min(1)
            .describe(DOCS_TOOL_TEXT.docsGaps.projectId),
          entity: z
            .string()
            .trim()
            .min(1)
            .max(200)
            .optional()
            .describe(DOCS_TOOL_TEXT.docsGaps.entity),
          limit: z
            .number()
            .int()
            .min(1)
            .max(50)
            .optional()
            .describe(DOCS_TOOL_TEXT.docsGaps.limit),
          startingAfter: z
            .string()
            .trim()
            .min(1)
            .optional()
            .describe(DOCS_TOOL_TEXT.docsGaps.startingAfter),
        })
      ),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(
      async ({ projectId, entity, limit, startingAfter }) => {
        const denial = requireReadCapability(config, 'documentation.read', {
          projectId,
        })
        if (denial) return denial
        const result = await client.docs.gaps(
          config.organizationId,
          projectId,
          {
            entity,
            limit,
            startingAfter,
          }
        )
        if (result.error) return toolError(result.error)
        return toolSuccess(formatDocsGaps(result.data), result.data)
      }
    )
  )
  const project = z
    .string()
    .min(1)
    .optional()
    .describe('Project ID or key; defaults to PROJECTS_PROJECT_ID.')
  server.registerTool(
    'docs.check',
    {
      outputSchema: docsCheckUnitsResultSchema,
      description: DOCS_TOOL_TEXT.docsCheck.description,
      inputSchema: lenientSchema(
        z.strictObject({
          paths: z
            .array(
              z.union([
                z.string().min(1).max(1024),
                z.strictObject({
                  path: z.string().min(1).max(1024),
                  status: z.literal('deleted'),
                }),
              ])
            )
            .max(200)
            .describe(DOCS_TOOL_TEXT.docsCheck.paths),
          noImpact: z
            .array(
              z.strictObject({
                path: z.string().min(1).max(1024),
                reason: z.string().max(2000),
              })
            )
            .max(200)
            .optional()
            .describe(DOCS_TOOL_TEXT.docsCheck.noImpact),
          run: z
            .string()
            .min(1)
            .max(200)
            .optional()
            .describe(DOCS_TOOL_TEXT.docsCheck.run),
          project,
        })
      ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const ref = args.project ?? process.env.PROJECTS_PROJECT_ID
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const denial = requireWriteCapability(config, 'documentation.read', {
        projectId: ref,
      })
      if (denial) return denial
      const directory = process.env.INIT_CWD ?? process.cwd()
      let paths: { path: string; hash?: string; status?: 'deleted' }[]
      try {
        paths = await Promise.all(
          args.paths.map(async (path) => {
            if (typeof path !== 'string') {
              normalizeRepositoryPath(path.path)
              return path
            }
            return { path, hash: await docsPathHash(directory, path) }
          })
        )
      } catch (error) {
        return toolError(
          'projects/invalid-request',
          `paths: cannot read workspace files in ${directory}: ${error instanceof Error ? error.message : 'unknown error'}`
        )
      }
      const runId = await resolveRunId(client, config, args.run)
      const executionId = currentExecutionId(config)
      const extra = {
        ...(runId ? { runId } : {}),
        ...(executionId ? { executionId } : {}),
        ...(args.noImpact?.length ? { noImpact: args.noImpact } : {}),
      }
      // D05: discovery runs first, so the check maps changed paths to the
      // entities it just stored. Only sessions that may write docs store them.
      const contracts =
        workerDocsWriteCapability(config) ||
        !requireWriteCapability(config, 'documentation.manage', {
          projectId: ref,
        })
          ? await discoverAndPostContracts(client, config, ref, directory, {
              changedPaths: paths.map((entry) => entry.path),
            })
          : null
      let result = await client.docs.checkUnits(config.organizationId, ref, {
        paths,
        ...extra,
      })
      if (result.error) return toolError(result.error)
      if (!result.data.profile && !knownProfiles.has(ref)) {
        let profile: ReturnType<typeof classifyDocsProject>
        try {
          profile = classifyDocsProject(
            await docsManifestFiles(directory),
            new Date().toISOString()
          )
        } catch (error) {
          return toolError(
            'projects/invalid-request',
            `paths: cannot classify workspace in ${directory}: ${error instanceof Error ? error.message : 'unknown error'}`
          )
        }
        result = await client.docs.checkUnits(config.organizationId, ref, {
          paths,
          profile,
          ...extra,
        })
        if (result.error) return toolError(result.error)
      }
      if (result.data.profile) knownProfiles.add(ref)
      const data = result.data
      return toolSuccess(
        `${formatDocsCheck(data)}${contracts ? `\n${contracts}` : ''}${await docsRequirementLine(client, config, runId)}`,
        data
      )
    })
  )
  server.registerTool(
    'docs.write',
    {
      outputSchema: docsWriteUnitsResultSchema,
      description: DOCS_TOOL_TEXT.docsWrite.description,
      inputSchema: lenientSchema(
        z.strictObject({
          units: z
            .array(docsUnitInputSchema)
            .min(1)
            .max(8)
            .describe(
              'Documentation units with structured fields, sections and source anchors.'
            ),
          project,
          directory: z
            .string()
            .refine(isAbsolute, 'Name an absolute folder.')
            .optional()
            .describe(DOCS_TOOL_TEXT.docsWrite.directory),
          commit: z
            .string()
            .trim()
            .min(1)
            .max(200)
            .optional()
            .describe(DOCS_TOOL_TEXT.docsWrite.commit),
        })
      ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const ref = args.project ?? process.env.PROJECTS_PROJECT_ID
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      let targetProjectRef = ref
      const briefWriteCapability = workerDocsWriteCapability(config)
      if (briefWriteCapability) {
        const denial = requireToolCapability(
          config,
          briefWriteCapability,
          'write'
        )
        if (denial) return denial
        const grantedProjectId = config.principal!.grant.projectId
        if (!grantedProjectId) {
          return toolError(
            'auth/forbidden-capability',
            'The worker lacks a bound project scope.'
          )
        }
        if (ref !== grantedProjectId) {
          const resolvedProject = await client.projects.retrieve(
            config.organizationId,
            ref
          )
          if (
            resolvedProject.error ||
            resolvedProject.data.id !== grantedProjectId
          ) {
            return toolError(
              'auth/forbidden-capability',
              `Project '${ref}' is outside the Brief's project scope.`
            )
          }
          targetProjectRef = resolvedProject.data.id
        }
        // A Brief with scopePaths limits sources to its scope; an
        // implementation Brief without them accepts any repository path.
        const scopePaths = config.principal!.briefScopePaths ?? []
        const forbiddenPaths = config.principal!.briefForbiddenPaths ?? []
        for (const unit of args.units as DocsUnitInput[]) {
          for (const source of unit.sources) {
            const allowed = isPathWithinBriefScope(source.path, {
              scopePaths: scopePaths.length > 0 ? scopePaths : ['**'],
              forbiddenPaths,
            })
            if (!allowed) {
              return toolError(
                'auth/forbidden-capability',
                `Source path '${source.path}' in unit '${unit.unitKey}' is outside the Brief's scope.`
              )
            }
          }
        }
      } else {
        const denial = requireWriteCapability(config, 'documentation.manage', {
          projectId: ref,
        })
        if (denial) return denial
      }
      const directory = args.directory ?? process.env.INIT_CWD ?? process.cwd()
      let sources: DocsSources
      let units: DocsUnitInput[]
      try {
        sources = await openDocsSources(directory, args.commit, docsPathHash)
        units = await Promise.all(
          (args.units as DocsUnitInput[]).map(async (unit) => ({
            ...unit,
            sources: await Promise.all(
              unit.sources.map(async (source) => ({
                ...source,
                hash: await sources.hash(source.path),
              }))
            ),
          }))
        )
      } catch (error) {
        return toolError(
          'projects/invalid-request',
          `sources: cannot read workspace files in ${directory}: ${error instanceof Error ? error.message : 'unknown error'}`
        )
      }
      const executionId = currentExecutionId(config)
      const staleWarnings = await staleDocsReadWarnings(client, {
        organizationId: config.organizationId,
        projectRef: targetProjectRef,
        unitKeys: units.map((unit) => unit.unitKey),
      })
      const result = await client.docs.writeUnits(
        config.organizationId,
        targetProjectRef,
        {
          batchId: docsUnitsBatchId(units),
          ...(executionId ? { executionId } : {}),
          units,
        }
      )
      if (result.error) {
        // D10: when the docs service is down, keep the drafts on disk so the
        // Run can report them and `eight76 run finalize` can retry them.
        const outageRunId = isDocsServiceOutage(result.error)
          ? await resolveRunId(client, config, undefined).catch(() => null)
          : null
        if (outageRunId) {
          const saved = await saveDocsDraftsForRecovery({
            root: sources.root,
            runId: outageRunId,
            projectRef: targetProjectRef,
            batchId: docsUnitsBatchId(units),
            executionId: executionId ?? null,
            error: result.error.message,
            units: units as Record<string, unknown>[],
          })
          return toolError(
            result.error.code,
            `${result.error.message} The units were saved to ${saved}/. Name that path in your Execution Report (docs.recoveryPath); eight76 run finalize retries them.`
          )
        }
        return toolError(result.error)
      }
      const runId = await resolveRunId(client, config, undefined)
      const warningLines = staleWarnings.length
        ? `\n${staleWarnings.join('\n')}`
        : ''
      return toolSuccess(
        `${formatDocsWrite(result.data)}${warningLines}${await docsRequirementLine(client, config, runId)}`,
        result.data
      )
    })
  )

  server.registerTool(
    'docs.archive',
    {
      outputSchema: docsBulkPagesResultSchema,
      description: DOCS_TOOL_TEXT.docsArchive.description,
      inputSchema: lenientSchema(
        z.strictObject({
          pageIds: docsBulkPageIdsSchema.describe(
            DOCS_TOOL_TEXT.docsArchive.pageIds
          ),
          project,
        })
      ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const ref =
        args.project ?? (process.env.PROJECTS_PROJECT_ID?.trim() || undefined)
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const denial = requireWriteCapability(config, 'documentation.manage', {
        projectId: ref,
      })
      if (denial) return denial
      const result = await client.docs.archivePages(
        config.organizationId,
        ref,
        {
          pageIds: args.pageIds,
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `Archived ${result.data.updated.length} page(s); ${result.data.missing.length} missing.`,
        result.data
      )
    })
  )

  server.registerTool(
    'docs.restore',
    {
      outputSchema: docsBulkPagesResultSchema,
      description: DOCS_TOOL_TEXT.docsRestore.description,
      inputSchema: lenientSchema(
        z.strictObject({
          pageIds: docsBulkPageIdsSchema.describe(
            DOCS_TOOL_TEXT.docsRestore.pageIds
          ),
          project,
        })
      ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const ref =
        args.project ?? (process.env.PROJECTS_PROJECT_ID?.trim() || undefined)
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const denial = requireWriteCapability(config, 'documentation.manage', {
        projectId: ref,
      })
      if (denial) return denial
      const result = await client.docs.restorePages(
        config.organizationId,
        ref,
        {
          pageIds: args.pageIds,
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `Restored ${result.data.updated.length} page(s); ${result.data.missing.length} missing.`,
        result.data
      )
    })
  )

  server.registerTool(
    'docs.delete',
    {
      outputSchema: docsBulkPagesResultSchema,
      description: DOCS_TOOL_TEXT.docsDelete.description,
      inputSchema: lenientSchema(
        z.strictObject({
          pageIds: docsBulkPageIdsSchema.describe(
            DOCS_TOOL_TEXT.docsDelete.pageIds
          ),
          confirm: z.literal(true).describe(DOCS_TOOL_TEXT.docsDelete.confirm),
          project,
        })
      ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      if (args.confirm !== true)
        return toolError(
          'projects/invalid-request',
          'Permanent page deletion requires confirm: true.'
        )
      const ref =
        args.project ?? (process.env.PROJECTS_PROJECT_ID?.trim() || undefined)
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const denial = requireWriteCapability(config, 'documentation.manage', {
        projectId: ref,
      })
      if (denial) return denial
      const result = await client.docs.deletePages(config.organizationId, ref, {
        pageIds: args.pageIds,
        confirm: true,
      })
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `Deleted ${result.data.updated.length} page(s); ${result.data.missing.length} missing.`,
        result.data
      )
    })
  )
}
