import type {
  AgentExecutionReport,
  AgentExecutionReportSummary,
  ExecutionReportKind,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './delivery.report-repository.js'
import * as delivery from './delivery.repository.js'
import {
  assertRunMutable,
  resolveEnabledTenant,
  resolveRun,
  type ServiceResult,
} from './delivery.service.js'
import {
  serializeAgentExecutionReport,
  serializeAgentExecutionReportSummary,
} from './delivery.serializers.js'
import type {
  CreateExecutionReportBody,
  FinalizeExecutionReportBody,
  ListExecutionReportsQuery,
} from './delivery.schemas.js'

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

export async function listExecutionReports(
  organizationId: string,
  query: ListExecutionReportsQuery
): Promise<
  ServiceResult<{
    items: AgentExecutionReportSummary[]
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
  }
  const rows = await repository.listExecutionReportSummaries(
    tenant.data.id,
    query
  )
  return {
    data: {
      items: rows
        .slice(0, query.limit)
        .map(serializeAgentExecutionReportSummary),
      hasMore: rows.length > query.limit,
      totalCount: null,
    },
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
  reportOutcome: string | null
  finishedAt: bigint | null
  updatedAt: bigint
}

export function legacyBackfillSourceRef(executionId: string) {
  return `legacy-agent-execution-report:${executionId}`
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
    outcome: execution.reportOutcome,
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
    id: generateId('agentExecutionReport'),
    ...mapped,
  })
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
    row.bodyMarkdown === body.bodyMarkdown &&
    (row.status === body.status ||
      (row.status === 'superseded' && body.status === 'final')) &&
    row.outcome === (body.outcome ?? null) &&
    row.artifactType === (body.artifactType ?? null) &&
    JSON.stringify(row.artifactMetadata) ===
      JSON.stringify(body.artifactMetadata ?? null) &&
    row.supersedesReportId === (body.supersedesReportId ?? null)
  )
}

export async function createExecutionReport(
  organizationId: string,
  executionId: string,
  body: CreateExecutionReportBody
): Promise<ServiceResult<AgentExecutionReport>> {
  if (body.status === 'final' && body.outcome == null) {
    return {
      data: null,
      error: getError('projects/execution-report-outcome-required'),
    }
  }
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const result = await repository.withReportWrite(
    tenant.data.id,
    executionId,
    async (store) => {
      const kind = body.kind ?? defaultReportKind(store.execution.role)
      if (body.sourceRef) {
        const existing = await store.source(body.sourceRef)
        if (existing)
          return sameSubmission(existing, body, kind)
            ? { data: serializeAgentExecutionReport(existing), error: null }
            : {
                data: null,
                error: getError('projects/execution-report-source-conflict'),
              }
      }
      const immutable = assertRunMutable(store.run)
      if (immutable) return { data: null, error: immutable }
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
          ? { data: serializeAgentExecutionReport(legacy), error: null }
          : {
              data: null,
              error: getError('projects/execution-report-source-conflict'),
            }
      }
      const timestamp = toDbUnixSeconds(nowUnixSeconds())
      const row = await store.create({
        id: generateId('agentExecutionReport'),
        kind,
        title: body.title ?? reportTitle(kind),
        summary: body.summary ?? '',
        bodyMarkdown: body.bodyMarkdown,
        status: body.status,
        outcome: body.outcome ?? null,
        sourceRef: body.sourceRef ?? null,
        artifactType: body.artifactType ?? null,
        artifactMetadata: body.artifactMetadata ?? null,
        supersedesReportId: body.supersedesReportId ?? null,
        submittedAt: timestamp,
        finalizedAt: body.status === 'final' ? timestamp : null,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      if (superseded)
        await store.update(superseded.id, {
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
          metadata: { sequence: row.sequence, kind, outcome: row.outcome },
          occurredAt: timestamp,
        })
      if (superseded)
        await store.recordEvent({
          id: generateId('deliveryEvent'),
          subjectType: 'report',
          subjectId: superseded.id,
          stepId: store.execution.stepId,
          briefId: store.execution.briefId,
          executionId: store.execution.id,
          reportId: superseded.id,
          eventType: 'report.superseded',
          actorType: 'system',
          metadata: { supersededBySequence: row.sequence },
          occurredAt: timestamp,
        })
      return { data: serializeAgentExecutionReport(row), error: null }
    }
  )
  return (
    result ?? {
      data: null,
      error: getError('projects/agent-execution-not-found'),
    }
  )
}

export async function retrieveExecutionReport(
  organizationId: string,
  reportId: string
): Promise<ServiceResult<AgentExecutionReport>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const row = await repository.retrieveExecutionReport(tenant.data.id, reportId)
  return row
    ? { data: serializeAgentExecutionReport(row), error: null }
    : { data: null, error: getError('projects/execution-report-not-found') }
}

export async function finalizeExecutionReport(
  organizationId: string,
  reportId: string,
  body: FinalizeExecutionReportBody
): Promise<ServiceResult<AgentExecutionReport>> {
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
          row.outcome === body.outcome &&
          (body.title === undefined || row.title === body.title) &&
          (body.summary === undefined || row.summary === body.summary) &&
          (body.bodyMarkdown === undefined ||
            row.bodyMarkdown === body.bodyMarkdown)
        return identical
          ? { data: serializeAgentExecutionReport(row), error: null }
          : { data: null, error: getError('projects/execution-report-final') }
      }
      if (row.status !== 'partial')
        return {
          data: null,
          error: getError('projects/execution-report-final'),
        }
      const immutable = assertRunMutable(store.run)
      if (immutable) return { data: null, error: immutable }
      const timestamp = toDbUnixSeconds(nowUnixSeconds())
      const final = await store.update(reportId, {
        ...body,
        status: 'final',
        finalizedAt: timestamp,
        updatedAt: timestamp,
      })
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
        metadata: { sequence: final.sequence, outcome: final.outcome },
        occurredAt: timestamp,
      })
      return { data: serializeAgentExecutionReport(final), error: null }
    }
  )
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
    items: AgentExecutionReport[]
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
    return { data: null, error: getError('projects/agent-execution-not-found') }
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
      items: rows.slice(0, limit).map(serializeAgentExecutionReport),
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
    items: AgentExecutionReport[]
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
      items: rows.slice(0, limit).map(serializeAgentExecutionReport),
      hasMore: rows.length > limit,
      totalCount: null,
    },
    error: null,
  }
}
