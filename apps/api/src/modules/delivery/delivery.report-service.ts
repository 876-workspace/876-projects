import type {
  ExecutionReport,
  ExecutionReportSummary,
  ExecutionReportKind,
  BriefKind,
} from '@876/projects/contracts'
import { isDeepStrictEqual } from 'node:util'
import { evaluateReport, type ReportFinding } from '@876/projects/guidance'
import { briefKindSchema, researchSourcesSchema } from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './delivery.report-repository.js'
import * as delivery from './delivery.repository.js'
import {
  resolveEnabledTenant,
  resolveRun,
  type ServiceResult,
} from './delivery.service.js'
import {
  serializeExecutionReport,
  serializeExecutionReportSummary,
} from './delivery.serializers.js'
import type {
  CreateExecutionReportBody,
  FinalizeExecutionReportBody,
  ListExecutionReportsQuery,
} from './delivery.schemas.js'
import { produceChildReportNotice } from './delivery.notice-service.js'
import { getLogger } from '../../platform/logger.js'
import { runMachineScan } from '../reviews/index.js'
import { getAttribution } from './delivery.attribution.js'
import { DOCS_MESSAGES } from '@876/projects/contracts'
import {
  docsPublishedByExecution,
  type ExecutionDocsPublished,
} from '../docs/docs.reconcile.js'
import { softwareModuleEnabled } from '../software/index.js'
import { cascadeExecutionReportFinalSafely } from './delivery.status-cascade.js'
import { advanceForDeliverySafely } from '../issues/index.js'

const log = getLogger('delivery-report-service')

export function defaultReportKind(role: string): ExecutionReportKind {
  switch (role) {
    case 'orchestrator':
      return 'orchestration'
    case 'implementer':
      return 'implementation'
    case 'reviewer':
      return 'review'
    case 'researcher':
      return 'research'
    case 'verifier':
      return 'verification'
    default:
      return 'general'
  }
}

function evaluateReportFindings(
  bodyMarkdown: string,
  kind: string
): ReportFinding[] {
  if (kind === 'recovery') return []
  try {
    return evaluateReport(bodyMarkdown, kind as BriefKind)
  } catch {
    return []
  }
}

export async function listExecutionReports(
  organizationId: string,
  query: ListExecutionReportsQuery,
  readableProjectIds?: string[]
): Promise<
  ServiceResult<{
    items: ExecutionReportSummary[]
    hasMore: boolean
    totalCount: null
  }>
> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  if (query.starting_after) {
    const cursor = await repository.retrieveExecutionReport(
      tenant.data.id,
      query.starting_after
    )
    if (!cursor)
      return {
        data: null,
        error: getError('projects/execution-report-not-found'),
      }
    if (readableProjectIds !== undefined) {
      const cursorProjectId =
        (cursor as { execution?: { run?: { projectId?: string | null } } })
          .execution?.run?.projectId ??
        (
          await prisma.executionReport.findFirst({
            where: { tenantId: tenant.data.id, id: query.starting_after },
            select: {
              execution: { select: { run: { select: { projectId: true } } } },
            },
          })
        )?.execution?.run?.projectId ??
        null
      if (!cursorProjectId || !readableProjectIds.includes(cursorProjectId)) {
        return {
          data: null,
          error: getError('projects/execution-report-not-found'),
        }
      }
    }
  }
  const rows = await repository.listExecutionReportSummaries(
    tenant.data.id,
    query,
    readableProjectIds
  )
  return {
    data: {
      items: rows.slice(0, query.limit).map(serializeExecutionReportSummary),
      hasMore: rows.length > query.limit,
      totalCount: null,
    },
    error: null,
  }
}

/** Completed-candidate Executions across the organization with their reports and recorded diff paths, for Home. */
export async function listRecentFinishedWork(
  organizationId: string,
  options: { limit: number }
): Promise<
  ServiceResult<
    Array<repository.FinishedExecutionRow & { changedPaths: string[] }>
  >
> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const rows = await repository.listRecentFinishedExecutions(
    tenant.data.id,
    options
  )
  const paths = await repository.listExecutionDiffPaths(
    tenant.data.id,
    rows.map((row) => row.id)
  )
  return {
    data: rows.map((row) => ({
      ...row,
      changedPaths: paths.get(row.id) ?? [],
    })),
    error: null,
  }
}

export function reportTitle(kind: ExecutionReportKind) {
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)} Report`
}

export type LegacyExecutionReportSource = {
  id: string
  role: string
  reportMarkdown: string | null
  reportSummary: string | null
  reportResult: string | null
  finishedAt: bigint | null
  updatedAt: bigint
}

export function legacyBackfillSourceRef(executionId: string) {
  return `legacy-execution-report:${executionId}`
}

export function buildLegacyBackfillReport(
  execution: LegacyExecutionReportSource
) {
  if (execution.reportMarkdown === null) return null
  const timestamp = execution.finishedAt ?? execution.updatedAt
  const kind = defaultReportKind(execution.role)
  return {
    kind,
    status: 'final' as const,
    result: execution.reportResult,
    title: reportTitle(kind),
    summary: execution.reportSummary ?? '',
    bodyMarkdown: execution.reportMarkdown,
    sourceRef: legacyBackfillSourceRef(execution.id),
    artifactType: null,
    artifactMetadata: null,
    supersedesReportId: null,
    submittedAt: timestamp,
    finalizedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

export async function preserveLegacyExecutionReport(
  store: repository.ReportWriteStore
) {
  const mapped = buildLegacyBackfillReport(store.execution)
  if (!mapped || (await store.hasReports())) return
  return store.create({
    id: generateId('executionReport'),
    ...mapped,
  })
}

// Headings under which a worker's own Documentation section is recognised:
// the report-implementation template's `docs` section and its synonyms.
const DOCS_SECTION_HEADINGS = new Set([
  'documentation',
  'docs',
  'docs published',
  'docs impact',
  'docs & 876 notes',
])

export function hasDocumentationSection(bodyMarkdown: string): boolean {
  return bodyMarkdown.split('\n').some((line) => {
    const match = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)
    return !!match && DOCS_SECTION_HEADINGS.has(match[1]!.trim().toLowerCase())
  })
}

export function documentationSection(published: ExecutionDocsPublished) {
  const lines = [
    `## ${DOCS_MESSAGES.reportSectionHeading}`,
    '',
    DOCS_MESSAGES.reportSectionAdded,
    '',
  ]
  if (published.pages.length) {
    lines.push('| Page | Kind | State |', '| ---- | ---- | ----- |')
    for (const page of published.pages)
      lines.push(
        `| ${page.unitKey} | ${page.kind} | ${
          page.missingFields.length
            ? `missing fields: ${page.missingFields.join(', ')}`
            : 'complete'
        } |`
      )
    lines.push('')
  }
  if (published.noImpact.length) {
    lines.push('No-impact reasons:')
    for (const item of published.noImpact)
      lines.push(`- ${item.path}: ${item.reason}`)
    lines.push('')
  }
  if (!published.pages.length && !published.noImpact.length)
    lines.push(DOCS_MESSAGES.reportSectionEmpty, '')
  return lines.join('\n').trimEnd()
}

/** The stored body of an implementation report: the worker's body, plus the Documentation section 876 adds when the worker wrote none. */
export function withDocumentationSection(
  bodyMarkdown: string,
  published: ExecutionDocsPublished
) {
  return hasDocumentationSection(bodyMarkdown)
    ? bodyMarkdown
    : `${bodyMarkdown.trimEnd()}\n\n${documentationSection(published)}\n`
}

// A retried submission carries the worker's body; the stored one may have the
// appended section.
function sameBody(stored: string, submitted: string) {
  return (
    stored === submitted ||
    stored.startsWith(
      `${submitted.trimEnd()}\n\n## ${DOCS_MESSAGES.reportSectionHeading}\n\n${DOCS_MESSAGES.reportSectionAdded}`
    )
  )
}

function sameSubmission(
  row: repository.ExecutionReportRow,
  body: CreateExecutionReportBody,
  kind: ExecutionReportKind
) {
  return (
    row.kind === kind &&
    row.title === (body.title ?? reportTitle(kind)) &&
    row.summary === (body.summary ?? '') &&
    sameBody(row.bodyMarkdown, body.bodyMarkdown) &&
    (row.status === body.status ||
      (row.status === 'superseded' && body.status === 'final')) &&
    row.result === (body.result ?? null) &&
    row.artifactType === (body.artifactType ?? null) &&
    // The database reorders JSON keys, so compare the values.
    isDeepStrictEqual(row.artifactMetadata, body.artifactMetadata ?? null) &&
    (body.supersedesReportId === undefined ||
      row.supersedesReportId === body.supersedesReportId)
  )
}

/** A final completed report means only review remains: move the Issues to In review (forward only). */
export async function advanceIssuesForFinalReport(
  tenantId: string,
  organizationId: string,
  executionId: string,
  result: string | null
) {
  if (result !== 'completed') return
  const execution = await delivery.retrieveExecution(tenantId, executionId)
  if (!execution) return
  const run = await delivery.retrieveRun(tenantId, execution.runId)
  const issueIds = [execution.assignedIssueId, run?.issueId].filter(
    (id): id is string => Boolean(id)
  )
  await advanceForDeliverySafely(organizationId, issueIds, 'in-review', {
    type: 'agent',
    id: executionId,
  })
}

type WrittenExecutionReport = {
  result: ServiceResult<ExecutionReport>
  /** Moves the Brief and the Issues on. Call it once the report is committed. */
  settle: () => Promise<void>
}

export async function createExecutionReport(
  organizationId: string,
  executionId: string,
  body: CreateExecutionReportBody
): Promise<ServiceResult<ExecutionReport>> {
  const written = await writeExecutionReport(organizationId, executionId, body)
  await written.settle()
  return written.result
}

/** Writes the report alone, inside the caller's transaction when it gives one. */
export async function writeExecutionReport(
  organizationId: string,
  executionId: string,
  body: CreateExecutionReportBody,
  transaction?: Prisma.TransactionClient
): Promise<WrittenExecutionReport> {
  const refused = (
    error: NonNullable<ServiceResult<ExecutionReport>['error']>
  ): WrittenExecutionReport => ({
    result: { data: null, error },
    settle: async () => {},
  })
  if (body.status === 'final' && body.result == null)
    return refused(getError('projects/execution-report-result-required'))
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return refused(tenant.error)
  let kind: ExecutionReportKind | undefined
  let createdFinal = false
  let executionBriefId: string | null = null
  const result = await repository.withReportWrite(
    tenant.data.id,
    executionId,
    async (store) => {
      kind =
        body.kind ??
        (store.briefKind
          ? briefKindSchema.parse(store.briefKind)
          : defaultReportKind(store.execution.role))
      if (
        (kind === 'research' && body.artifactMetadata != null) ||
        body.artifactType === 'research-sources'
      ) {
        const parsed = researchSourcesSchema.safeParse(body.artifactMetadata)
        if (!parsed.success || body.artifactType !== 'research-sources')
          return {
            data: null,
            error: getError('projects/invalid-request', {
              description:
                'Research sources require artifactType research-sources and metadata { sources: [{ url, title, claim, verified }] }.',
            }),
          }
      }
      if (body.sourceRef) {
        const existing = await store.source(body.sourceRef)
        if (existing)
          return sameSubmission(existing, body, kind) ||
            (existing.kind === 'recovery' && kind === 'recovery')
            ? {
                data: {
                  ...serializeExecutionReport(existing),
                  findings: evaluateReportFindings(
                    existing.bodyMarkdown,
                    existing.kind
                  ),
                },
                error: null,
              }
            : {
                data: null,
                error: getError('projects/execution-report-source-conflict'),
              }
      }
      // One final report per Execution: the same content again is that report,
      // and changed content replaces it. A recovery report is a separate one.
      const current =
        body.status === 'final' ? await store.currentFinal() : null
      const comparable =
        current && (current.kind === 'recovery') === (kind === 'recovery')
          ? current
          : null
      if (
        comparable &&
        sameSubmission(
          comparable,
          { ...body, supersedesReportId: undefined },
          kind
        )
      )
        return {
          data: {
            ...serializeExecutionReport(comparable),
            findings: evaluateReportFindings(
              comparable.bodyMarkdown,
              comparable.kind
            ),
          },
          error: null,
        }
      let superseded: repository.ExecutionReportRow | null = null
      if (body.supersedesReportId) {
        superseded = await store.report(body.supersedesReportId)
        if (!superseded || superseded.status === 'superseded')
          return {
            data: null,
            error: getError('projects/execution-report-supersession-invalid'),
          }
      }
      const legacy = await preserveLegacyExecutionReport(store)
      if (body.sourceRef && legacy?.sourceRef === body.sourceRef) {
        return sameSubmission(legacy, body, kind)
          ? {
              data: {
                ...serializeExecutionReport(legacy),
                findings: evaluateReportFindings(
                  legacy.bodyMarkdown,
                  legacy.kind
                ),
              },
              error: null,
            }
          : {
              data: null,
              error: getError('projects/execution-report-source-conflict'),
            }
      }
      const timestamp = toDbUnixSeconds(nowUnixSeconds())
      const bodyMarkdown =
        kind === 'implementation' &&
        !hasDocumentationSection(body.bodyMarkdown) &&
        (await softwareModuleEnabled(tenant.data.id))
          ? withDocumentationSection(
              body.bodyMarkdown,
              await docsPublishedByExecution(
                tenant.data.id,
                store.run.projectId,
                store.execution.runId,
                executionId
              )
            )
          : body.bodyMarkdown
      const row = await store.create({
        id: generateId('executionReport'),
        kind,
        title: body.title ?? reportTitle(kind),
        summary: body.summary ?? '',
        bodyMarkdown,
        status: body.status,
        result: body.result ?? null,
        sourceRef: body.sourceRef ?? null,
        artifactType: body.artifactType ?? null,
        artifactMetadata: body.artifactMetadata ?? null,
        supersedesReportId:
          body.supersedesReportId ?? comparable?.id ?? null,
        submittedAt: timestamp,
        finalizedAt: body.status === 'final' ? timestamp : null,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      if (row.status === 'final') {
        createdFinal = true
        executionBriefId = store.execution.briefId
      }
      const retired = [superseded, comparable].flatMap((old, index) =>
        old && (index === 0 || old.id !== superseded?.id) ? [old] : []
      )
      for (const old of retired)
        await store.update(old.id, {
          status: 'superseded',
          updatedAt: timestamp,
        })
      if (row.status === 'final' || superseded)
        await store.refreshProjection(timestamp)
      await store.recordEvent({
        id: generateId('deliveryEvent'),
        subjectType: 'report',
        subjectId: row.id,
        stepId: store.execution.stepId,
        briefId: store.execution.briefId,
        executionId: store.execution.id,
        reportId: row.id,
        eventType: 'report.submitted',
        actorType: 'system',
        metadata: { sequence: row.sequence, kind, status: row.status },
        occurredAt: timestamp,
      })
      if (row.status === 'final')
        await store.recordEvent({
          id: generateId('deliveryEvent'),
          subjectType: 'report',
          subjectId: row.id,
          stepId: store.execution.stepId,
          briefId: store.execution.briefId,
          executionId: store.execution.id,
          reportId: row.id,
          eventType: 'report.finalized',
          actorType: 'system',
          metadata: { sequence: row.sequence, kind, result: row.result },
          occurredAt: timestamp,
        })
      for (const old of retired)
        await store.recordEvent({
          id: generateId('deliveryEvent'),
          subjectType: 'report',
          subjectId: old.id,
          stepId: store.execution.stepId,
          briefId: store.execution.briefId,
          executionId: store.execution.id,
          reportId: old.id,
          eventType: 'report.superseded',
          actorType: 'system',
          metadata: { supersededBySequence: row.sequence },
          occurredAt: timestamp,
        })
      if (store.execution.parentExecutionId) {
        await produceChildReportNotice({
          tenantId: tenant.data.id,
          execution: store.execution,
          report: row,
          updated: comparable !== null,
          timestamp,
          txClient: store.txClient,
        })
      }
      return {
        data: {
          ...serializeExecutionReport(row),
          findings: evaluateReportFindings(bodyMarkdown, kind!),
        },
        error: null,
      }
    },
    transaction
  )
  const settle = async () => {
    if (result?.data && createdFinal && executionBriefId) {
      await cascadeExecutionReportFinalSafely(
        tenant.data.id,
        executionId,
        result.data.result
      )
    }
    if (result?.data && result.data.kind === 'recovery') {
      const { recordRecoveryContinuationNoteSafely } =
        await import('../plans/index.js')
      await recordRecoveryContinuationNoteSafely(tenant.data.id, executionId, {
        summary: result.data.summary,
        bodyMarkdown: result.data.bodyMarkdown,
      })
    }
    if (result?.data && createdFinal) {
      await advanceIssuesForFinalReport(
        tenant.data.id,
        organizationId,
        executionId,
        result.data.result
      )
    }
  }
  return result
    ? { result, settle }
    : refused(getError('projects/execution-not-found'))
}

export async function retrieveExecutionReport(
  organizationId: string,
  reportId: string
): Promise<ServiceResult<ExecutionReport>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const row = await repository.retrieveExecutionReport(tenant.data.id, reportId)
  return row
    ? { data: serializeExecutionReport(row), error: null }
    : { data: null, error: getError('projects/execution-report-not-found') }
}

export async function finalizeExecutionReport(
  organizationId: string,
  reportId: string,
  body: FinalizeExecutionReportBody
): Promise<ServiceResult<ExecutionReport>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const existing = await repository.retrieveExecutionReport(
    tenant.data.id,
    reportId
  )
  if (!existing)
    return {
      data: null,
      error: getError('projects/execution-report-not-found'),
    }
  let finalizedNow = false
  let executionBriefId: string | null = null
  const result = await repository.withReportWrite(
    tenant.data.id,
    existing.executionId,
    async (store) => {
      const row = await store.report(reportId)
      if (!row)
        return {
          data: null,
          error: getError('projects/execution-report-not-found'),
        }
      if (row.status === 'final') {
        const identical =
          row.result === body.result &&
          (body.title === undefined || row.title === body.title) &&
          (body.summary === undefined || row.summary === body.summary) &&
          (body.bodyMarkdown === undefined ||
            row.bodyMarkdown === body.bodyMarkdown)
        return identical
          ? {
              data: {
                ...serializeExecutionReport(row),
                findings: evaluateReportFindings(row.bodyMarkdown, row.kind),
              },
              error: null,
            }
          : { data: null, error: getError('projects/execution-report-final') }
      }
      if (row.status !== 'partial')
        return {
          data: null,
          error: getError('projects/execution-report-final'),
        }
      const timestamp = toDbUnixSeconds(nowUnixSeconds())
      const final = await store.update(reportId, {
        ...body,
        status: 'final',
        finalizedAt: timestamp,
        updatedAt: timestamp,
      })
      finalizedNow = true
      executionBriefId = store.execution.briefId
      await store.refreshProjection(timestamp)
      await store.recordEvent({
        id: generateId('deliveryEvent'),
        subjectType: 'report',
        subjectId: final.id,
        stepId: store.execution.stepId,
        briefId: store.execution.briefId,
        executionId: store.execution.id,
        reportId: final.id,
        eventType: 'report.finalized',
        actorType: 'system',
        metadata: { sequence: final.sequence, result: final.result },
        occurredAt: timestamp,
      })
      return {
        data: {
          ...serializeExecutionReport(final),
          findings: evaluateReportFindings(final.bodyMarkdown, final.kind),
        },
        error: null,
      }
    }
  )
  if (result?.data && finalizedNow && executionBriefId) {
    await cascadeExecutionReportFinalSafely(
      tenant.data.id,
      existing.executionId,
      result.data.result
    )
  }
  if (result?.data && finalizedNow) {
    await advanceIssuesForFinalReport(
      tenant.data.id,
      organizationId,
      existing.executionId,
      result.data.result
    )
  }
  if (result?.data) {
    void runMachineScan(organizationId, existing.executionId)
      .then((scan) => {
        if (scan.error !== null) {
          log.warn(
            { executionId: existing.executionId, error: scan.error },
            'machine scan after report finalize failed'
          )
        }
      })
      .catch((error: unknown) => {
        log.warn(
          { executionId: existing.executionId, err: error },
          'machine scan after report finalize threw'
        )
      })
  }
  return (
    result ?? {
      data: null,
      error: getError('projects/execution-report-not-found'),
    }
  )
}

export async function listReportsByExecution(
  organizationId: string,
  executionId: string,
  options: { limit?: number; startingAfter?: string } = {}
): Promise<
  ServiceResult<{
    items: ExecutionReport[]
    hasMore: boolean
    totalCount: null
  }>
> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const execution = await delivery.retrieveExecution(
    tenant.data.id,
    executionId
  )
  if (!execution)
    return { data: null, error: getError('projects/execution-not-found') }
  const run = await resolveRun(tenant.data.id, execution.runId)
  if (run.error !== null) return run
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 100)
  if (options.startingAfter) {
    const cursor = await repository.retrieveExecutionReport(
      tenant.data.id,
      options.startingAfter
    )
    if (!cursor || cursor.executionId !== executionId)
      return {
        data: null,
        error: getError('projects/execution-report-not-found'),
      }
  }
  const rows = await repository.listReportsByExecution(
    tenant.data.id,
    executionId,
    { ...options, limit }
  )
  return {
    data: {
      items: rows.slice(0, limit).map(serializeExecutionReport),
      hasMore: rows.length > limit,
      totalCount: null,
    },
    error: null,
  }
}

export async function listReportsByRun(
  organizationId: string,
  runId: string,
  options: { limit?: number; startingAfter?: string } = {}
): Promise<
  ServiceResult<{
    items: ExecutionReport[]
    hasMore: boolean
    totalCount: null
  }>
> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error !== null) return run
  if (
    options.startingAfter &&
    !(await repository.retrieveReportInRun(
      tenant.data.id,
      runId,
      options.startingAfter
    ))
  )
    return {
      data: null,
      error: getError('projects/execution-report-not-found'),
    }
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 100)
  const rows = await repository.listReportsByRun(tenant.data.id, runId, {
    ...options,
    limit,
  })
  return {
    data: {
      items: rows.slice(0, limit).map(serializeExecutionReport),
      hasMore: rows.length > limit,
      totalCount: null,
    },
    error: null,
  }
}

export type MachineScanFacts = {
  executionId: string
  briefId: string | null
  scopePaths: string[]
  forbiddenPaths: string[]
  verifications: Array<{
    id: string
    name: string
    kind: string
    status: string
    summary: string
  }>
  changedPaths: string[]
}

/**
 * Recorded facts for one Execution: its verifications (those tied to the
 * Execution, or to its Brief and Run when they name no Execution), the Brief's
 * scope globs and the paths its recorded change touched.
 */
export async function readMachineScanFacts(
  organizationId: string,
  executionId: string
): Promise<ServiceResult<MachineScanFacts>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const execution = await delivery.retrieveExecution(
    tenant.data.id,
    executionId
  )
  if (!execution)
    return { data: null, error: getError('projects/execution-not-found') }
  const brief = execution.briefId
    ? await delivery.retrieveBrief(tenant.data.id, execution.briefId)
    : null
  const checks = await delivery.listChecksByRun(tenant.data.id, execution.runId)
  const attribution = await getAttribution(organizationId, { executionId })
  if (attribution.error !== null) return attribution
  return {
    data: {
      executionId: execution.id,
      briefId: execution.briefId ?? null,
      scopePaths: brief?.scopePaths ?? [],
      forbiddenPaths: brief?.forbiddenPaths ?? [],
      verifications: checks
        .filter((check) =>
          check.executionId
            ? check.executionId === execution.id
            : (check.briefId ?? null) === (execution.briefId ?? null)
        )
        .map((check) => ({
          id: check.id,
          name: check.name,
          kind: check.kind,
          status: check.status,
          summary: check.summary,
        })),
      // An Execution query returns the Execution shape, which lists `paths`.
      changedPaths:
        'paths' in attribution.data
          ? attribution.data.paths.map((p) => p.path)
          : [],
    },
    error: null,
  }
}
