import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { sessionInclude } from './agent-session.mapper.js'

export const transaction = <T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>
) => prisma.$transaction(work)
export const retrieve = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string
) =>
  tx.execution.findFirst({
    where: { tenantId, id, sessionTitle: { not: null } },
    include: sessionInclude,
  })
export const list = (tx: Prisma.TransactionClient, tenantId: string) =>
  tx.execution.findMany({
    where: { tenantId, sessionTitle: { not: null } },
    include: sessionInclude,
  })
export async function touch(tenantId: string, id: string) {
  await prisma.execution.updateMany({
    where: {
      tenantId,
      id,
      sessionTitle: { not: null },
      finishedAt: null,
      status: 'running',
    },
    data: { lastServerActivityAt: BigInt(Math.floor(Date.now() / 1000)) },
  })
}
