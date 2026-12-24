import { describe, expect, it, vi } from 'vitest'

const queryRaw = vi.hoisted(() => vi.fn())
vi.mock('../../db/index.js', () => ({ prisma: { $queryRaw: queryRaw } }))

import {
  blockReachSql,
  listBlockReach,
  type NextIssueGraphInput,
} from './suggestions.repository.js'

const base: NextIssueGraphInput = {
  tenantId: 'ten_1',
  scope: { type: 'project', id: 'prj_1' },
  access: null,
  membershipId: null,
  now: 1_700_000_000,
}

function build(over: Partial<NextIssueGraphInput> = {}) {
  const sql = blockReachSql({ ...base, ...over })
  return { text: sql.sql.replace(/\s+/g, ' '), values: sql.values }
}

describe('block reach query', () => {
  it('never writes', () => {
    expect(build().text).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/)
  })

  it('returns numbers for bigint columns', async () => {
    queryRaw.mockResolvedValue([{ rootId: 'a', createdAt: 5n, depth: 2 }])

    expect(await listBlockReach(base)).toEqual([
      { rootId: 'a', createdAt: 5, depth: 2 },
    ])
  })
})
