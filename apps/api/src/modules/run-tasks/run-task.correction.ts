import type { Prisma } from '../../db/generated/prisma/client.js'
import { writeTaskAttempt } from './run-task.attempt.repository.js'

/**
 * Records the first attempt of an Execution working a Correction task, inside
 * the caller's transaction. Retrying the same binding returns the stored attempt.
 */
export async function startCorrectionAttempt(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string
    taskId: string
    runId: string
    executionId: string
    startedAt: bigint
  }
): Promise<void> {
  await writeTaskAttempt(tx, {
    tenantId: params.tenantId,
    taskId: params.taskId,
    runId: params.runId,
    executionId: params.executionId,
    status: 'in-progress',
    startedAt: params.startedAt,
    completedAt: null,
    failureReason: null,
    updatedAt: params.startedAt,
    retry: true,
    sourceRef: `correction-bind:${params.taskId}:${params.executionId}`,
  })
}
