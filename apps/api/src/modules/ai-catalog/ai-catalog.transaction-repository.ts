import { AsyncLocalStorage } from 'node:async_hooks'
import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'

const catalogueTransaction = new AsyncLocalStorage<Prisma.TransactionClient>()
export function db() {
  return catalogueTransaction.getStore() ?? prisma
}

export async function withCatalogTransaction<T>(
  work: () => Promise<T>
): Promise<T> {
  if (catalogueTransaction.getStore()) return work()
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(789, 1)`
      return catalogueTransaction.run(tx, work)
    },
    { maxWait: 2_000, timeout: 120000 }
  )
}
