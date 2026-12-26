import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'

export function listRunExecutionEvidence(
  tenantId: string,
  runIds: string[],
  db: Prisma.TransactionClient = prisma
) {
  return db.execution.findMany({
    where: { tenantId, runId: { in: runIds } },
    select: { id: true, runId: true, parentExecutionId: true, startedAt: true },
  })
}

export function listRunReportEvidence(
  tenantId: string,
  runIds: string[],
  db: Prisma.TransactionClient = prisma
) {
  return db.executionReport.findMany({
    where: { tenantId, execution: { tenantId, runId: { in: runIds } } },
    select: {
      id: true,
      executionId: true,
      status: true,
      result: true,
      kind: true,
      submittedAt: true,
      finalizedAt: true,
      execution: { select: { runId: true } },
    },
  })
}
