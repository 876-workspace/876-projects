import type { CompletedScope } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const queryRaw = vi.hoisted(() => vi.fn())
vi.mock('../../db/index.js', () => ({ prisma: { $queryRaw: queryRaw } }))

import { readClosedFeed } from './home-dashboard.closed-feed.repository.js'

const snapshot = { counts: { issues: 0, agents: 0, people: 0 }, issues: [] }
const now = 1_000_000

async function query(scope: CompletedScope) {
  await readClosedFeed({
    tenantId: 'tenant_1',
    now,
    scope,
    userId: 'usr_1',
    membershipId: 'mem_1',
  })
  const [statement] = queryRaw.mock.calls.at(-1) as [
    { sql: string; values: unknown[] },
  ]
  return statement
}

beforeEach(() => {
  queryRaw.mockReset()
  queryRaw.mockResolvedValue([snapshot])
})

describe('closed feed query', () => {
  it.each(['everyone', 'projects', 'mine'] as const)(
    'reads counts and rows from one attributed 24-hour set for %s',
    async (scope) => {
      const { sql, values } = await query(scope)

      expect(queryRaw).toHaveBeenCalledTimes(1)
      expect(
        sql.match(/LEFT JOIN projects_execution_launch_provenance/g)
      ).toHaveLength(1)
      expect(sql).toContain('attributed AS (')
      expect(sql).toContain('AS counts FROM attributed')
      expect(sql).toContain('FROM attributed a')
      expect(sql).not.toContain('recent')
      expect(sql).not.toMatch(/LIMIT \?/)
      expect(values).not.toContain(200)
    }
  )

  it('falls back to an agent event only for an unmatched finalize close', async () => {
    const { sql } = await query('everyone')

    expect(sql).toMatch(
      /WHERE matched\.id IS NULL\s+AND ev\.actor_type = 'system' AND ev\.actor_id = 'run-finalize'/
    )
    expect(sql).toContain('e.id = COALESCE(matched.id, fallback.id)')
  })

  it('excludes a close exactly 24 hours old and any future close', async () => {
    const { sql, values } = await query('everyone')

    expect(sql).toMatch(/completed_at > \?/)
    expect(sql).not.toContain('completed_at >= ?')
    expect(sql).toMatch(/i\.completed_at <= \?/)
    expect(values).toContain(BigInt(now - 86400))
    expect(values).toContain(BigInt(now))
  })
})
