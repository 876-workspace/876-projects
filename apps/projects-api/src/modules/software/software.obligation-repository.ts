import { randomUUID, createHash } from 'node:crypto'
import { prisma } from '../../db/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import type {
  SoftwareReconcileInput,
  SoftwareReconcileResult,
} from '@876/projects/contracts'

export async function enqueue(
  tenantId: string,
  organizationId: string,
  projectId: string,
  input: SoftwareReconcileInput
) {
  const now = BigInt(Math.floor(Date.now() / 1000))
  const stableInput = input.docs
    ? {
        ...input,
        docs: {
          ...input.docs,
          ...(input.docs.source
            ? { source: { ...input.docs.source, observedAt: 0 } }
            : {}),
          ...(input.docs.references
            ? {
                references: input.docs.references.map((reference) => ({
                  ...reference,
                  collectedAt: 0,
                  collectorLatencyMs: 0,
                })),
              }
            : {}),
        },
      }
    : input
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(stableInput))
    .digest('hex')
  const row = await prisma.reconciliationObligation.upsert({
    where: {
      tenantId_runId_sourceRef: {
        tenantId,
        runId: input.runId,
        sourceRef: input.sourceRef,
      },
    },
    create: {
      id: `recobl_${randomUUID().replaceAll('-', '')}`,
      tenantId,
      organizationId,
      projectId,
      runId: input.runId,
      sourceRef: input.sourceRef,
      fingerprint,
      payload: JSON.parse(JSON.stringify(input)) as Prisma.InputJsonValue,
      createdAt: now,
      updatedAt: now,
      nextAttemptAt: now,
    },
    update: {},
  })
  return row.fingerprint === fingerprint ? row : null
}
export async function claim(id?: string) {
  const now = BigInt(Math.floor(Date.now() / 1000))
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT id FROM reconciliation_obligations
      WHERE status = 'pending' AND next_attempt_at <= ${now}
        AND (claimed_until IS NULL OR claimed_until < ${now})
        ${id ? Prisma.sql`AND id = ${id}` : Prisma.empty}
      ORDER BY next_attempt_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
    `)
    if (!rows[0]) return null
    return tx.reconciliationObligation.update({
      where: { id: rows[0].id },
      data: {
        claimedUntil: now + 60n,
        attempts: { increment: 1 },
        updatedAt: now,
      },
    })
  })
}
export async function settle(
  id: string,
  attempt: number,
  outcome:
    | { status: 'fulfilled'; result: SoftwareReconcileResult }
    | { status: 'pending' | 'rejected'; errorCode: string }
) {
  const now = BigInt(Math.floor(Date.now() / 1000))
  return prisma.reconciliationObligation.updateMany({
    where: { id, attempts: attempt, status: 'pending' },
    data: {
      status: outcome.status,
      ...(outcome.status === 'fulfilled'
        ? { result: outcome.result, lastErrorCode: null }
        : { lastErrorCode: outcome.errorCode }),
      claimedUntil: null,
      updatedAt: now,
      nextAttemptAt:
        now + BigInt(Math.min(3600, 15 * 2 ** Math.min(attempt, 8))),
    },
  })
}
export async function list(tenantId: string, runId: string) {
  return (
    await prisma.reconciliationObligation.findMany({
      where: { tenantId, runId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        runId: true,
        sourceRef: true,
        status: true,
        attempts: true,
        lastErrorCode: true,
        nextAttemptAt: true,
      },
    })
  ).map((row) => ({ ...row, nextAttemptAt: Number(row.nextAttemptAt) }))
}
