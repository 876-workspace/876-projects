import type { CompletedScope } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const queryRaw = vi.hoisted(() => vi.fn())
vi.mock('../../db/index.js', () => ({ prisma: { $queryRaw: queryRaw } }))

import { readClosedFeed } from './home-dashboard.closed-feed.repository.js'

const snapshot = { counts: { issues: 0, agents: 0, people: 0 }, issues: [] }
const now = 1_000_000

async function query(
  scope: CompletedScope,
  limits: Partial<Parameters<typeof readClosedFeed>[0]> = {}
) {
  await readClosedFeed({
    tenantId: 'tenant_1',
    now,
    scope,
    userId: 'usr_1',
    membershipId: 'mem_1',
    ...limits,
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
  it.each(['everyone', 'projects', 'mine', 'for-you', 'team:team_1'] as const)(
    'reads counts and rows from one attributed set for %s',
    async (scope) => {
      const { sql, values } = await query(scope)

      expect(queryRaw).toHaveBeenCalledTimes(1)
      expect(
        sql.match(/LEFT JOIN projects_execution_launch_provenance/g)
      ).toHaveLength(1)
      expect(sql).toContain('attributed AS (')
      expect(sql).toContain('AS counts FROM attributed')
      expect(sql).toContain('FROM attributed a')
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

  it('reads seven days when the window is widened', async () => {
    const { values } = await query('everyone', { windowSeconds: 604800 })

    expect(values).toContain(BigInt(now - 604800))
    expect(values).not.toContain(BigInt(now - 86400))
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

/** The visibility-filtered eligibility set, and the view applied after it. */
function parts(sql: string) {
  const [eligible, rest] = sql.split('), windowed AS (')
  const attributed = rest!.split('attributed AS (')[1]!.split('), counted AS (')
  return { eligible: eligible!, view: attributed[0]!.split(') a ').at(-1)! }
}

describe('closed feed views', () => {
  it('counts an agent close from a Run the viewer started as Mine', async () => {
    const { sql, values } = await query('mine')
    const { eligible, view } = parts(sql)

    expect(sql).toContain('run.created_by_user_id AS run_created_by_user_id')
    expect(view).toContain('a.assignee_user_id = ?')
    expect(view).toContain('a.person_id = ?')
    expect(view).toContain('a.run_created_by_user_id = ?')
    // Filtering eligibility by assignee would drop unassigned agent work.
    expect(eligible).not.toContain('assignee_user_id = ?')
    expect(values.filter((value) => value === 'usr_1')).toHaveLength(3)
  })

  it('returns nothing for Mine without a verified viewer', async () => {
    const { sql } = await query('mine', { userId: null })

    expect(parts(sql).view).toContain('WHERE FALSE')
  })

  it('widens My projects to projects linked to a member Team', async () => {
    const { sql, values } = await query('projects', {
      memberTeamIds: ['team_1'],
    })
    const { view } = parts(sql)

    expect(view).toContain('projects_project_members')
    expect(view).toContain('projects_project_teams')
    expect(values).toContain('team_1')
  })

  it('joins Mine, member Teams and member projects for For you', async () => {
    const { sql } = await query('for-you', { memberTeamIds: ['team_1'] })
    const { view } = parts(sql)

    expect(view).toContain('a.run_created_by_user_id = ?')
    expect(view).toContain('a.team_id IN (?)')
    expect(view).toContain('projects_project_members')
  })

  it('keeps unreadable projects out of a readable Team view', async () => {
    const { sql, values } = await query('team:team_1', {
      readableProjectIds: ['prj_open'],
      readableTeamIds: ['team_1'],
    })
    const { eligible, view } = parts(sql)

    expect(eligible).toContain('i.project_id IN (?)')
    expect(values).toContain('prj_open')
    expect(view).toContain('WHERE a.team_id = ?')
  })
})
