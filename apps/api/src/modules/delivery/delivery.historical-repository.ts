import { randomUUID } from 'node:crypto'
import type { z } from 'zod'
import { prisma } from '../../db/index.js'
import type { historicalReconciliationSchema } from './delivery.historical.js'
import { parseTrackingPolicySnapshot } from './delivery.policy-snapshot.js'

export async function finalizeHistoricalRun(
  tenantId: string,
  runId: string,
  input: z.infer<typeof historicalReconciliationSchema>,
  actorId: string,
  cutoff: number
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects_runs WHERE tenant_id = ${tenantId} AND id = ${runId} FOR UPDATE`
    const run = await tx.run.findFirst({ where: { tenantId, id: runId } })
    if (
      !run ||
      run.createdAt >= BigInt(cutoff) ||
      ['completed', 'failed', 'canceled'].includes(run.status)
    )
      return false
    if (parseTrackingPolicySnapshot(run.trackingPolicySnapshot)?.version === 2)
      return false
    const active = await tx.execution.count({
      where: { tenantId, runId, status: { in: ['queued', 'running'] } },
    })
    if (active > 0) return false
    const now = BigInt(Math.floor(Date.now() / 1000))
    await tx.historicalRunReconciliation.create({
      data: {
        id: `histrec_${randomUUID().replaceAll('-', '')}`,
        tenantId,
        runId,
        reconciliationBasis: input.reconciliationBasis,
        actorId,
        sourceEvidence: input.sourceEvidence,
        missingEvidence: input.missingEvidence,
        originalStatus: run.status,
        createdAt: now,
      },
    })
    // Historical gaps stay explicit. This operation never claims complete acceptance or fabricates evidence.
    await tx.run.update({
      where: { id: runId },
      data: {
        status: 'completed',
        result: 'partial',
        completionSummary: input.summary,
        completedAt: now,
        updatedAt: now,
      },
    })
    return true
  })
}
