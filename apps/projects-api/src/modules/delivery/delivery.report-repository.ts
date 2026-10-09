import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { AgentExecutionReport } from '@876/projects/contracts'
import type { ListExecutionReportsQuery } from './delivery.schemas.js'
import {
  deliveryEventData,
  type DeliveryEventDraft,
} from './delivery.event-repository.js'

export type ExecutionReportRow = Omit<
  AgentExecutionReport,
  | 'object'
  | 'kind'
  | 'status'
  | 'outcome'
  | 'submittedAt'
  | 'finalizedAt'
  | 'createdAt'
  | 'updatedAt'
  | 'artifactMetadata'
> & {
  kind: string
  status: string
  outcome: string | null
  submittedAt: bigint
  finalizedAt: bigint | null
  createdAt: bigint
  updatedAt: bigint
  artifactMetadata: unknown
}
export type ReportInsert = Omit<
  ExecutionReportRow,
  'tenantId' | 'executionId' | 'sequence'
>
export type ReportUpdate = Pick<ExecutionReportRow, 'status' | 'updatedAt'> &
  Partial<
    Pick<
      ExecutionReportRow,
      'outcome' | 'title' | 'summary' | 'bodyMarkdown' | 'finalizedAt'
    >
  >

// Run-first locking is shared by create/finalize so completion cannot race a
// report write. Only repository-owned operations enter this transaction.
export async function withReportWrite<T>(
  tenantId: string,
  executionId: string,
  operation: (store: ReportWriteStore) => Promise<T>
): Promise<T | null> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT r.id FROM projects_implementation_runs r
      JOIN projects_agent_executions e ON e.run_id = r.id
      WHERE r.tenant_id = ${tenantId} AND e.tenant_id = ${tenantId}
        AND e.id = ${executionId} FOR UPDATE OF r
    `)
    if (locked.length === 0) return null
    await tx.$queryRaw(Prisma.sql`
      SELECT id FROM projects_agent_executions
      WHERE tenant_id = ${tenantId} AND id = ${executionId} FOR UPDATE
    `)
    const execution = await tx.agentExecution.findFirst({
      where: { tenantId, id: executionId },
      include: { run: true },
    })
    if (!execution) return null
    const scope = { tenantId, executionId }
    return operation({
      execution,
      run: execution.run,
      report: async (id) =>
        (await tx.agentExecutionReport.findFirst({
          where: { ...scope, id },
        })) as ExecutionReportRow | null,
      source: async (sourceRef) =>
        (await tx.agentExecutionReport.findFirst({
          where: { ...scope, sourceRef },
        })) as ExecutionReportRow | null,
      hasReports: async () =>
        (await tx.agentExecutionReport.findFirst({
          where: scope,
          select: { id: true },
        })) !== null,
      create: async (data) => {
        const max = await tx.agentExecutionReport.aggregate({
          where: scope,
          _max: { sequence: true },
        })
        return (await tx.agentExecutionReport.create({
          data: {
            ...data,
            artifactMetadata:
              data.artifactMetadata === null
                ? Prisma.DbNull
                : (data.artifactMetadata as Prisma.InputJsonValue),
            ...scope,
            sequence: (max._max.sequence ?? 0) + 1,
          },
        })) as ExecutionReportRow
      },
      update: async (id, data) =>
        (await tx.agentExecutionReport.update({
          where: { id, ...scope },
          data,
        })) as ExecutionReportRow,
      recordEvent: async (event) => {
        await tx.deliveryEvent.create({
          data: {
            ...deliveryEventData(
              tenantId,
              execution.run.projectId,
              execution.run.issueId,
              execution.runId,
              event.id,
              {
                ...event,
                executionId: event.executionId ?? executionId,
              }
            ),
            metadata: event.metadata ?? undefined,
          },
        })
      },
      refreshProjection: async (updatedAt) => {
        const latest = await tx.agentExecutionReport.findFirst({
          where: { ...scope, status: 'final' },
          orderBy: { sequence: 'desc' },
          select: { bodyMarkdown: true, summary: true, outcome: true },
        })
        await tx.agentExecution.update({
          where: { id: executionId, tenantId },
          data: {
            reportMarkdown: latest?.bodyMarkdown ?? null,
            reportSummary: latest?.summary ?? null,
            reportOutcome: latest?.outcome ?? null,
            updatedAt,
          },
        })
      },
    })
  })
}

export type ReportWriteStore = {
  execution: {
    id: string
    tenantId: string
    runId: string
    stepId: string | null
    briefId: string | null
    role: string
    reportMarkdown: string | null
    reportSummary: string | null
    reportOutcome: string | null
    finishedAt: bigint | null
    updatedAt: bigint
  }
  run: { id: string; tenantId: string; status: string }
  report(id: string): Promise<ExecutionReportRow | null>
  source(sourceRef: string): Promise<ExecutionReportRow | null>
  hasReports(): Promise<boolean>
  create(data: ReportInsert): Promise<ExecutionReportRow>
  update(id: string, data: ReportUpdate): Promise<ExecutionReportRow>
  recordEvent(event: DeliveryEventDraft & { id: string }): Promise<void>
  refreshProjection(updatedAt: bigint): Promise<void>
}

export function retrieveExecutionReport(tenantId: string, id: string) {
  return prisma.agentExecutionReport.findFirst({ where: { tenantId, id } })
}

export function listReportsByExecution(
  tenantId: string,
  executionId: string,
  options: { limit: number; startingAfter?: string }
) {
  return prisma.agentExecutionReport.findMany({
    where: { tenantId, executionId },
    orderBy: [{ sequence: 'desc' }, { id: 'desc' }],
    take: options.limit + 1,
    ...(options.startingAfter
      ? { cursor: { id: options.startingAfter }, skip: 1 }
      : {}),
  })
}

export function retrieveReportInRun(
  tenantId: string,
  runId: string,
  id: string
) {
  return prisma.agentExecutionReport.findFirst({
    where: { tenantId, id, execution: { tenantId, runId } },
  })
}

export function listReportsByRun(
  tenantId: string,
  runId: string,
  options: { limit: number; startingAfter?: string }
) {
  return prisma.agentExecutionReport.findMany({
    where: { tenantId, execution: { tenantId, runId } },
    orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    take: options.limit + 1,
    ...(options.startingAfter
      ? { cursor: { id: options.startingAfter }, skip: 1 }
      : {}),
  })
}

const REPORT_SUMMARY_SELECT = {
  id: true,
  tenantId: true,
  executionId: true,
  sequence: true,
  kind: true,
  status: true,
  outcome: true,
  title: true,
  summary: true,
  sourceRef: true,
  artifactType: true,
  supersedesReportId: true,
  submittedAt: true,
  finalizedAt: true,
  createdAt: true,
  updatedAt: true,
  execution: {
    select: {
      modelKey: true,
      rawModelIdentifier: true,
      modelProviderKey: true,
      harnessKey: true,
      routeKey: true,
      role: true,
      run: {
        select: {
          id: true,
          number: true,
          issueId: true,
          projectId: true,
          issue: { select: { identifier: true } },
          project: { select: { key: true } },
        },
      },
    },
  },
} satisfies Prisma.AgentExecutionReportSelect

export type ExecutionReportSummaryRow = Prisma.AgentExecutionReportGetPayload<{
  select: typeof REPORT_SUMMARY_SELECT
}>

function filter<T>(value: T | T[] | undefined) {
  return value === undefined
    ? undefined
    : { in: Array.isArray(value) ? value : [value] }
}

export function reportListWhere(
  tenantId: string,
  query: ListExecutionReportsQuery
): Prisma.AgentExecutionReportWhereInput {
  return {
    tenantId,
    executionId: query.executionId,
    kind: filter(query.kind),
    status: filter(query.status),
    outcome: filter(query.outcome),
    submittedAt:
      query.submittedFrom === undefined && query.submittedTo === undefined
        ? undefined
        : {
            gte:
              query.submittedFrom === undefined
                ? undefined
                : BigInt(query.submittedFrom),
            lte:
              query.submittedTo === undefined
                ? undefined
                : BigInt(query.submittedTo),
          },
    execution: {
      tenantId,
      role: filter(query.role),
      modelKey: filter(query.modelKey),
      modelProviderKey: filter(query.modelProviderKey),
      harnessKey: filter(query.harnessKey),
      routeKey: filter(query.routeKey),
      run: {
        tenantId,
        id: query.runId,
        projectId: query.projectId,
        issueId: query.issueId,
      },
    },
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: 'insensitive' } },
            { summary: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  }
}

export function listExecutionReportSummaries(
  tenantId: string,
  query: ListExecutionReportsQuery
) {
  return prisma.agentExecutionReport.findMany({
    where: reportListWhere(tenantId, query),
    select: REPORT_SUMMARY_SELECT,
    orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.starting_after
      ? { cursor: { id: query.starting_after }, skip: 1 }
      : {}),
  })
}
