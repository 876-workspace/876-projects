import { AsyncLocalStorage } from 'node:async_hooks'

export type QueryCount = { queries: number }
const counts = new AsyncLocalStorage<QueryCount>()

/** Counts Prisma SQL events dispatched within the current request or test. */
export function withDatabaseQueryCount<T>(work: (count: QueryCount) => T): T {
  const count = { queries: 0 }
  return counts.run(count, () => work(count))
}

export function recordDatabaseQuery(): void {
  const count = counts.getStore()
  if (count) count.queries++
}
