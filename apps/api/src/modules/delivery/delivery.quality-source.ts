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
    calculatedCost: number | null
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
export async function listQualityExecutions(
  tenantId: string
): Promise<QualityExecutionRow[]> {
  const rows = await prisma.execution.findMany({
    where: { tenantId },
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
    where: { tenantId },
    select: {
      executionId: true,
      inputTokens: true,
      outputTokens: true,
      calculatedCost: true,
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
            inputTokens: u.inputTokens,
            outputTokens: u.outputTokens,
            calculatedCost:
              u.calculatedCost === null ? null : Number(u.calculatedCost),
          }
        : null,
    }
  })
}
