import { prisma } from '../../db/index.js'
import { endRunExecutions } from './delivery.execution-sweep.js'
import { withRunTransaction } from './delivery.repository.js'

/** A worker still on the Issue, else the last one to end, in any Run. */
export async function lastWorkerResult(
  tenantId: string,
  assignedIssueId: string
) {
  const worker = {
    tenantId,
    assignedIssueId,
    parentExecutionId: { not: null },
  }
  const unfinished = await prisma.execution.findFirst({
    where: { ...worker, status: { in: ['queued', 'running'] } },
    select: { status: true },
  })
  if (unfinished) return unfinished
  return prisma.execution.findFirst({
    where: { ...worker, finishedAt: { not: null } },
    orderBy: [{ finishedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    select: { status: true },
  })
}

export async function listGoalLabels(
  tenantId: string,
  goalIds: readonly string[]
): Promise<{ id: string; key: string }[]> {
  if (goalIds.length === 0) return []
  return prisma.goal.findMany({
    where: { tenantId, id: { in: [...goalIds] } },
    select: { id: true, key: true },
  })
}

/** Ends the open sessions of one Run, except the ones named in `keepIds`. */
export async function endOpenRunSessions(
  tenantId: string,
  runId: string,
  keepIds: readonly string[],
  timestamp: bigint
): Promise<string[]> {
  const ended = await withRunTransaction(tenantId, runId, (tx) =>
    endRunExecutions(tx, tenantId, timestamp, runId, keepIds)
  )
  return ended ?? []
}
