import { briefSnapshotSchema } from '@876/projects'
import { prisma } from '../../db/index.js'

export type QualityExecutionRow = {
  id: string
  role: string
  briefId: string | null
  taskId: string | null
  taskClass: string | null
  modelKey: string | null
  rawModelIdentifier: string | null
  modelFamily: string | null
  harnessKey: string | null
  reasoningEffort: string | null
  continuationOfExecutionId: string | null
  projectId: string
  briefSize: string | null
  briefKind: string | null
  hasReport: boolean
  /** Guidance revisions delivered when the Execution joined (briefSnapshot.guidance). */
  snapshotGuidance: { slug: string; revisionId: string; kind: string }[]
  createdAt: bigint
  /** Null when the Execution has no usage rollup. */
  usage: {
    inputTokens: number | null
    outputTokens: number | null
    apiValue: string | null
    currency: string | null
  } | null
}

function parseSnapshotGuidance(
  snapshot: unknown
): QualityExecutionRow['snapshotGuidance'] {
  const parsed = briefSnapshotSchema
    .pick({ guidance: true })
    .safeParse(snapshot)
  return parsed.success ? parsed.data.guidance : []
}

/**
 * Executions with the identity, Brief, report-presence and usage-rollup facts
 * the model-quality queries need. Reads the ExecutionUsage rollup; never
 * recomputes usage.
 */
export type QualityExecutionFilter = {
  executionId?: string
  executionIds?: string[]
  briefIds?: string[]
  projectId?: string
  projectIds?: string[]
  role?: string
  /** Seconds, inclusive. */
  since?: bigint
  until?: bigint
  hasReport?: boolean
}

export async function listQualityExecutions(
  tenantId: string,
  filter: QualityExecutionFilter = {}
): Promise<QualityExecutionRow[]> {
  const created: { gte?: bigint; lte?: bigint } = {}
  if (filter.since !== undefined) created.gte = filter.since
  if (filter.until !== undefined) created.lte = filter.until
  const runProjectFilter =
    filter.projectId && filter.projectIds !== undefined
      ? filter.projectIds.includes(filter.projectId)
        ? { run: { projectId: filter.projectId } }
        : { run: { projectId: { in: [] as string[] } } }
      : filter.projectId
        ? { run: { projectId: filter.projectId } }
        : filter.projectIds !== undefined
          ? { run: { projectId: { in: filter.projectIds } } }
          : {}
  const rows = await prisma.execution.findMany({
    where: {
      tenantId,
      ...(filter.executionId ? { id: filter.executionId } : {}),
      ...(filter.executionIds ? { id: { in: filter.executionIds } } : {}),
      ...(filter.briefIds ? { briefId: { in: filter.briefIds } } : {}),
      ...runProjectFilter,
      ...(filter.role ? { role: filter.role } : {}),
      ...(created.gte !== undefined || created.lte !== undefined
        ? { createdAt: created }
        : {}),
      ...(filter.hasReport ? { reports: { some: {} } } : {}),
    },
    select: {
      id: true,
      role: true,
      briefId: true,
      taskId: true,
      modelKey: true,
      rawModelIdentifier: true,
      modelFamily: true,
      harnessKey: true,
      reasoningEffort: true,
      continuationOfExecutionId: true,
      createdAt: true,
      briefSnapshot: true,
      run: { select: { projectId: true } },
      brief: { select: { size: true, kind: true } },
      task: { select: { taskClass: true } },
      reports: { select: { id: true }, take: 1 },
    },
  })
  const usage = await prisma.executionUsage.findMany({
    where: { tenantId, executionId: { in: rows.map((row) => row.id) } },
    select: {
      executionId: true,
      inputTokens: true,
      outputTokens: true,
      apiValue: true,
      apiValueCurrency: true,
    },
  })
  const usageByExecution = new Map(usage.map((u) => [u.executionId, u]))
  return rows.map((row) => {
    const u = usageByExecution.get(row.id)
    return {
      id: row.id,
      role: row.role,
      briefId: row.briefId,
      taskId: row.taskId,
      taskClass: row.task?.taskClass ?? null,
      modelKey: row.modelKey,
      rawModelIdentifier: row.rawModelIdentifier,
      modelFamily: row.modelFamily,
      harnessKey: row.harnessKey,
      reasoningEffort: row.reasoningEffort,
      continuationOfExecutionId: row.continuationOfExecutionId,
      projectId: row.run.projectId,
      briefSize: row.brief?.size ?? null,
      briefKind: row.brief?.kind ?? null,
      hasReport: row.reports.length > 0,
      snapshotGuidance: parseSnapshotGuidance(row.briefSnapshot),
      createdAt: row.createdAt,
      usage: u
        ? {
            inputTokens: u.inputTokens === null ? null : Number(u.inputTokens),
            outputTokens:
              u.outputTokens === null ? null : Number(u.outputTokens),
            apiValue: u.apiValue?.toFixed() ?? null,
            currency: u.apiValueCurrency,
          }
        : null,
    }
  })
}

/** One Execution with its quality facts, by id. */
export async function retrieveQualityExecution(
  tenantId: string,
  executionId: string
): Promise<QualityExecutionRow | null> {
  const [row] = await listQualityExecutions(tenantId, { executionId })
  return row ?? null
}
