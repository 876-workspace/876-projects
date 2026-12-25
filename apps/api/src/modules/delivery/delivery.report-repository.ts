import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { ExecutionReport } from '@876/projects/contracts'
import type { ListExecutionReportsQuery } from './delivery.schemas.js'
import {
  deliveryEventData,
  type DeliveryEventDraft,
} from './delivery.event-repository.js'

export type ExecutionReportRow = Omit<
  ExecutionReport,
  | 'object'
  | 'kind'
  | 'status'
  | 'result'
  | 'submittedAt'
  | 'finalizedAt'
  | 'createdAt'
  | 'updatedAt'
  | 'artifactMetadata'
> & {
  kind: string
  status: string
  result: string | null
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
      'result' | 'title' | 'summary' | 'bodyMarkdown' | 'finalizedAt'
    >
  >

// Run-first locking is shared by create/finalize so completion cannot race a
// report write. Only repository-owned operations enter this transaction.
export async function withReportWrite<T>(
  tenantId: string,
  executionId: string,
  operation: (store: ReportWriteStore) => Promise<T>,
  transaction?: Prisma.TransactionClient
): Promise<T | null> {
  const write = async (tx: Prisma.TransactionClient) => {
    const locked = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT r.id FROM projects_runs r
      JOIN projects_executions e ON e.run_id = r.id
      WHERE r.tenant_id = ${tenantId} AND e.tenant_id = ${tenantId}
        AND e.id = ${executionId} FOR UPDATE OF r
    `)
    if (locked.length === 0) return null
    await tx.$queryRaw(Prisma.sql`
      SELECT id FROM projects_executions
      WHERE tenant_id = ${tenantId} AND id = ${executionId} FOR UPDATE
    `)
    const execution = await tx.execution.findFirst({
      where: { tenantId, id: executionId },
      include: {
        run: true,
        runtimeBinding: true,
        brief: { select: { key: true, title: true } },
      },
    })
    if (!execution) return null
    const scope = { tenantId, executionId }
    return operation({
      execution,
      briefKind: execution.briefId
        ? ((
            await tx.brief.findFirst({
              where: {
                tenantId,
                id: execution.briefId,
                runId: execution.runId,
              },
              select: { kind: true },
            })
          )?.kind ?? null)
        : null,
      run: execution.run,
      report: async (id) =>
        (await tx.executionReport.findFirst({
          where: { ...scope, id },
        })) as ExecutionReportRow | null,
      source: async (sourceRef) =>
        (await tx.executionReport.findFirst({
          where: { ...scope, sourceRef },
        })) as ExecutionReportRow | null,
      currentFinal: async () =>
        (await tx.executionReport.findFirst({
          where: { ...scope, status: 'final' },
          orderBy: { sequence: 'desc' },
        })) as ExecutionReportRow | null,
      hasReports: async () =>
        (await tx.executionReport.findFirst({
          where: scope,
          select: { id: true },
        })) !== null,
      create: async (data) => {
        const max = await tx.executionReport.aggregate({
          where: scope,
          _max: { sequence: true },
        })
        return (await tx.executionReport.create({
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
        (await tx.executionReport.update({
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
        const latest = await tx.executionReport.findFirst({
          where: { ...scope, status: 'final' },
          orderBy: { sequence: 'desc' },
          select: { bodyMarkdown: true, summary: true, result: true },
        })
        await tx.execution.update({
          where: { id: executionId, tenantId },
          data: {
            reportMarkdown: latest?.bodyMarkdown ?? null,
            reportSummary: latest?.summary ?? null,
            reportResult: latest?.result ?? null,
            updatedAt,
          },
        })
      },
      txClient: tx,
    })
  }
  return transaction ? write(transaction) : prisma.$transaction(write)
}

export type ReportWriteStore = {
  briefKind?: string | null
  execution: {
    id: string
    tenantId: string
    runId: string
    stepId: string | null
    briefId: string | null
    parentExecutionId?: string | null
    taskId?: string | null
    role: string
    reportMarkdown: string | null
    reportSummary: string | null
    reportResult: string | null
    finishedAt: bigint | null
    updatedAt: bigint
    runtimeBinding?: { harness?: string | null; model?: string | null } | null
    brief?: { key: string; title: string } | null
  }
  run: { id: string; tenantId: string; status: string; projectId: string }
  report(id: string): Promise<ExecutionReportRow | null>
  source(sourceRef: string): Promise<ExecutionReportRow | null>
  /** The final report that has not been superseded. */
  currentFinal(): Promise<ExecutionReportRow | null>
  hasReports(): Promise<boolean>
  create(data: ReportInsert): Promise<ExecutionReportRow>
  update(id: string, data: ReportUpdate): Promise<ExecutionReportRow>
  recordEvent(event: DeliveryEventDraft & { id: string }): Promise<void>
  refreshProjection(updatedAt: bigint): Promise<void>
  txClient?: Prisma.TransactionClient
}

export function retrieveExecutionReport(tenantId: string, id: string) {
  return prisma.executionReport.findFirst({ where: { tenantId, id } })
}

/** `runId` null looks across every Run: a Brief keeps its attempts when a retry starts in a new Run. */
export function latestFinalReportForBrief(
  tenantId: string,
  runId: string | null,
  briefId: string
) {
  return prisma.executionReport.findFirst({
    where: {
      tenantId,
      status: 'final',
      execution: { tenantId, ...(runId ? { runId } : {}), briefId },
    },
    orderBy: [{ finalizedAt: 'desc' }, { id: 'desc' }],
  })
}

export function listReportsByExecution(
  tenantId: string,
  executionId: string,
  options: { limit: number; startingAfter?: string }
) {
  return prisma.executionReport.findMany({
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
  return prisma.executionReport.findFirst({
    where: { tenantId, id, execution: { tenantId, runId } },
  })
}

export function listReportsByRun(
  tenantId: string,
  runId: string,
  options: { limit: number; startingAfter?: string }
) {
  return prisma.executionReport.findMany({
    where: { tenantId, execution: { tenantId, runId } },
    orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    take: options.limit + 1,
    ...(options.startingAfter
      ? { cursor: { id: options.startingAfter }, skip: 1 }
      : {}),
  })
}

const REPORT_SUMMARY_SELECT = {
  artifactMetadata: true,
  id: true,
  tenantId: true,
  executionId: true,
  sequence: true,
  kind: true,
  status: true,
  result: true,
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
      launchProvenance: { select: { resolvedModel: true } },
      modelKey: true,
      rawModelIdentifier: true,
      modelProviderKey: true,
      harnessKey: true,
      routeKey: true,
      role: true,
      assignedIssue: { select: { id: true, identifier: true } },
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
} satisfies Prisma.ExecutionReportSelect

export type ExecutionReportSummaryRow = Prisma.ExecutionReportGetPayload<{
  select: typeof REPORT_SUMMARY_SELECT
}>

function filter<T>(value: T | T[] | undefined) {
  return value === undefined
    ? undefined
    : { in: Array.isArray(value) ? value : [value] }
}

export function reportListWhere(
  tenantId: string,
  query: ListExecutionReportsQuery,
  readableProjectIds?: string[]
): Prisma.ExecutionReportWhereInput {
  const projectFilter =
    readableProjectIds !== undefined
      ? query.projectId
        ? readableProjectIds.includes(query.projectId)
          ? query.projectId
          : { in: [] as string[] }
        : { in: readableProjectIds }
      : query.projectId
  return {
    tenantId,
    executionId: query.executionId,
    kind: filter(query.kind),
    status: filter(query.status),
    result: filter(query.result),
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
      ...(query.modelKey
        ? {
            AND: [
              {
                OR: [
                  {
                    launchProvenance: {
                      is: { resolvedModel: filter(query.modelKey) },
                    },
                  },
                  {
                    modelKey: filter(query.modelKey),
                    OR: [
                      { launchProvenance: null },
                      { launchProvenance: { is: { resolvedModel: null } } },
                      { launchProvenance: { is: { resolvedModel: '' } } },
                    ],
                  },
                ],
              },
            ],
          }
        : {}),
      modelProviderKey: filter(query.modelProviderKey),
      harnessKey: filter(query.harnessKey),
      routeKey: filter(query.routeKey),
      ...(query.issueId
        ? {
            OR: [
              { assignedIssueId: query.issueId },
              { assignedIssueId: null, run: { issueId: query.issueId } },
            ],
          }
        : {}),
      run: {
        tenantId,
        id: query.runId,
        projectId: projectFilter,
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
  query: ListExecutionReportsQuery,
  readableProjectIds?: string[]
) {
  return prisma.executionReport.findMany({
    where: reportListWhere(tenantId, query, readableProjectIds),
    select: REPORT_SUMMARY_SELECT,
    orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.starting_after
      ? { cursor: { id: query.starting_after }, skip: 1 }
      : {}),
  })
}

const COMPLETED_REPORT_FALLBACK_STATUSES = [
  'failed',
  'interrupted',
  'quota-exhausted',
]

/**
 * Executions that may have a derived outcome of `completed`, newest first,
 * across the whole tenant with their reports, person candidates and recorded
 * diff paths. Home narrows the candidates to completed outcomes and lets a
 * worker's own report win over any synthetic recovery report.
 */
export function listRecentFinishedExecutions(
  tenantId: string,
  options: { limit: number }
) {
  return prisma.execution.findMany({
    where: {
      tenantId,
      OR: [
        { status: 'completed' },
        {
          status: { in: COMPLETED_REPORT_FALLBACK_STATUSES },
          reports: {
            some: {
              status: 'final',
              result: 'completed',
            },
          },
        },
      ],
    },
    select: {
      id: true,
      briefId: true,
      status: true,
      terminationReason: true,
      sessionTitle: true,
      harnessKey: true,
      modelKey: true,
      canonicalModelKey: true,
      rawModelIdentifier: true,
      startedAt: true,
      finishedAt: true,
      updatedAt: true,
      acceptedByUserId: true,
      brief: { select: { title: true } },
      parent: {
        select: {
          run: { select: { createdByUserId: true } },
        },
      },
      issueClaims: {
        select: { ownerUserId: true },
        orderBy: { startedAt: 'desc' },
        take: 1,
      },
      assignedIssue: {
        select: {
          identifier: true,
          summary: true,
          assigneeUserId: true,
          creatorActorId: true,
        },
      },
      run: {
        select: {
          createdByUserId: true,
          issue: {
            select: {
              identifier: true,
              summary: true,
              assigneeUserId: true,
              creatorActorId: true,
            },
          },
          project: { select: { key: true } },
        },
      },
      reports: {
        where: { status: { in: ['final', 'partial'] } },
        orderBy: { sequence: 'desc' },
        select: {
          id: true,
          kind: true,
          status: true,
          result: true,
          title: true,
          summary: true,
          submittedAt: true,
        },
      },
    },
    orderBy: [{ finishedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
    take: options.limit,
  })
}

export type FinishedExecutionRow = Awaited<
  ReturnType<typeof listRecentFinishedExecutions>
>[number]

/** Changed paths of each Execution's recorded diff, keyed by Execution id. */
export async function listExecutionDiffPaths(
  tenantId: string,
  executionIds: string[]
): Promise<Map<string, string[]>> {
  if (executionIds.length === 0) return new Map()
  const changes = await prisma.repositoryChange.findMany({
    where: {
      tenantId,
      executionId: { in: executionIds },
      source: 'execution-diff',
    },
    select: {
      executionId: true,
      changedPaths: { select: { path: true }, orderBy: { path: 'asc' } },
    },
  })
  const paths = new Map<string, string[]>()
  for (const change of changes) {
    if (!change.executionId) continue
    const known = paths.get(change.executionId) ?? []
    for (const { path } of change.changedPaths)
      if (!known.includes(path)) known.push(path)
    paths.set(change.executionId, known)
  }
  return paths
}
