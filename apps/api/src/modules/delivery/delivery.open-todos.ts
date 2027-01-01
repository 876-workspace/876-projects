import type { Prisma } from '../../db/generated/prisma/client.js'

const OPEN_TODO_STATUSES = ['pending', 'in-progress', 'in_progress']

/**
 * Closes the to-dos that sessions left open when they ended, with their
 * attempts. They become skipped for every outcome: only the agent marks a
 * to-do as done. Returns how many to-dos it skipped.
 */
export async function skipOpenTodos(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: readonly string[],
  timestamp: bigint
): Promise<number> {
  if (!executionIds.length) return 0
  const open = { tenantId, status: { in: OPEN_TODO_STATUSES } }
  const skipped = await tx.runTask.updateMany({
    where: { ...open, assignedExecutionId: { in: [...executionIds] } },
    data: {
      status: 'skipped',
      updatedAt: timestamp,
      revision: { increment: 1 },
    },
  })
  await tx.runTaskAttempt.updateMany({
    where: { ...open, executionId: { in: [...executionIds] } },
    data: { status: 'skipped', updatedAt: timestamp },
  })
  return skipped.count
}
