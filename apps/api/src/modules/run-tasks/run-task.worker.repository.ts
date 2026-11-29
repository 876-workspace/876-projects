import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

/** A worker may implement only a task owned by its direct parent in this Run. */
export function resolveWorkerTask(
  tenantId: string,
  runId: string,
  parentExecutionId: string | null | undefined,
  taskId: string,
  tx: Prisma.TransactionClient = prisma
) {
  if (!parentExecutionId) return Promise.resolve(null)
  return tx.runTask.findFirst({
    where: {
      id: taskId,
      tenantId,
      assignedExecutionId: parentExecutionId,
      assignee: { tenantId, runId, role: 'orchestrator', finishedAt: null },
    },
    select: { id: true, issueId: true, title: true },
  })
}
