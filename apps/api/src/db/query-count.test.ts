import { it, expect } from 'vitest'
import { recordDatabaseQuery, withDatabaseQueryCount } from './query-count.js'

it('isolates query totals across concurrent requests', async () => {
  const totals = await Promise.all([
    withDatabaseQueryCount(async (count) => {
      recordDatabaseQuery()
      await Promise.resolve()
      recordDatabaseQuery()
      return count.queries
    }),
    withDatabaseQueryCount(async (count) => {
      recordDatabaseQuery()
      await Promise.resolve()
      return count.queries
    }),
  ])
  expect(totals).toEqual([2, 1])
})
