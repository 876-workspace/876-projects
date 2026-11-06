import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

export function withDocsTransaction<T>(
  transaction: Prisma.TransactionClient | undefined,
  work: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return transaction ? work(transaction) : prisma.$transaction(work)
}
