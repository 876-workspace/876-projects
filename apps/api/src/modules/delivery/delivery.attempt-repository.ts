import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'

export function listRunAttemptEvidence(
  tenantId: string,
  runIds: string[],
  db: Prisma.TransactionClient = prisma
) {
  return db.execution.findMany({
    where: {
      tenantId,
      runId: { in: runIds },
      parentExecutionId: { not: null },
      assignedIssueId: { not: null },
    },
    select: {
      id: true,
      runId: true,
      assignedIssueId: true,
      briefId: true,
      createdAt: true,
      brief: { select: { predecessorBriefId: true, continuationReason: true } },
      reports: {
        where: { tenantId, status: { not: 'superseded' } },
        select: { sequence: true, result: true },
      },
    },
  })
}
