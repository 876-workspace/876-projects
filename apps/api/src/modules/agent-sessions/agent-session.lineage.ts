import type { Prisma } from '../../db/generated/prisma/client.js'
import { TERMINAL_STATES } from '../execution-requests/execution-request.policy.js'
import type { SessionRow } from './agent-session.mapper.js'

/** Writes a session's new parent and depth, on itself, its claims and its subtree. */
export async function moveLineage(
  tx: Prisma.TransactionClient,
  tenantId: string,
  row: Pick<SessionRow, 'id' | 'delegationDepth' | 'parentExecutionId'>,
  parentId: string | null,
  depth: number
) {
  const delta = depth - row.delegationDepth
  await tx.execution.update({
    where: { id: row.id },
    data: {
      parentExecutionId: parentId,
      delegationDepth: depth,
      launchedByExecutionId: parentId === null ? row.parentExecutionId : null,
    },
  })
  await tx.issueClaim.updateMany({
    where: { tenantId, executionId: row.id, releasedAt: null },
    data: { parentExecutionId: parentId },
  })
  // The board reads a worker's orchestrator from its open request. A session
  // with no parent queues under itself.
  await tx.runDispatchItem.updateMany({
    where: {
      tenantId,
      taskId: row.id,
      state: { notIn: [...TERMINAL_STATES] },
    },
    data: {
      parentExecutionId: parentId ?? row.id,
      updatedAt: BigInt(Math.floor(Date.now() / 1000)),
    },
  })
  if (delta === 0) return
  let level = [row.id]
  const moved = new Set(level)
  while (level.length) {
    const children: { id: string; delegationDepth: number }[] =
      await tx.execution.findMany({
        where: { tenantId, parentExecutionId: { in: level } },
        select: { id: true, delegationDepth: true },
      })
    const next = children.filter((child) => !moved.has(child.id))
    for (const child of next) {
      moved.add(child.id)
      await tx.execution.update({
        where: { id: child.id },
        data: { delegationDepth: child.delegationDepth + delta },
      })
    }
    level = next.map((child) => child.id)
  }
}
