import { describe, expect, it, vi } from 'vitest'

const queryRaw = vi.hoisted(() => vi.fn())
vi.mock('../../db/index.js', () => ({ prisma: { $queryRaw: queryRaw } }))

import {
  blockReachSql,
  listBlockReach,
  MAX_BLOCK_DEPTH,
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

/** The text of one CTE, up to the next one. */
function cte(text: string, from: string, to: string) {
  return text.slice(text.indexOf(from), text.indexOf(to))
}

describe('block reach query', () => {
  it('walks only dependencies with a depth cap and a cycle guard', () => {
    const { text, values } = build()

    expect(text).toContain('WITH RECURSIVE')
    expect(text).toContain('FROM projects_issue_dependencies d')
    expect(text).not.toContain('projects_issue_relations')
    expect(text).toContain('UNION SELECT w.root, e.dst, w.depth + 1')
    expect(text).toContain('w.node <> w.root AND w.depth < ?::int')
    expect(values).toContain(MAX_BLOCK_DEPTH)
  })

  it('limits the graph to the scope and the caller’s access', () => {
    const { text, values } = build({
      access: {
        projectIds: ['prj_1'],
        allowShared: false,
        teamIds: undefined,
      },
    })
    const nodes = cte(text, 'nodes AS', 'edges AS')

    expect(nodes).toContain('i.project_id = ?')
    expect(nodes).toContain('i.project_id = ANY(?::text[])')
    expect(nodes).toContain('ws.category = ANY(?::text[])')
    expect(nodes).toContain('i.deleted_at IS NULL')
    expect(values).toContain('prj_1')
  })

  it('limits a Goal scope to the Goal’s Issues', () => {
    const { text, values } = build({ scope: { type: 'goal', id: 'goal_1' } })

    expect(cte(text, 'nodes AS', 'edges AS')).toContain('i.goal_id = ?')
    expect(values).toContain('goal_1')
  })

  it('suggests only ready Issues, whoever may read their blockers', () => {
    const { text } = build({
      access: {
        projectIds: ['prj_1'],
        allowShared: false,
        teamIds: undefined,
      },
    })
    const blocked = cte(text, 'blocked AS', 'candidates AS')

    expect(blocked).toContain('projects_issue_dependencies')
    expect(blocked).not.toContain('i.project_id = ANY')
    expect(text).toContain('i.id NOT IN (SELECT id FROM blocked)')
  })

  it('suggests a user’s own Issues and unassigned ones in their Projects', () => {
    const { text, values } = build({
      scope: { type: 'user', id: 'user_1' },
      membershipId: 'mem_1',
    })
    const candidates = cte(text, 'candidates AS', 'SELECT reach.root')

    // The user narrows who is suggested, never which work counts as unblocked.
    expect(cte(text, 'nodes AS', 'edges AS')).not.toContain('assignee_user_id')
    expect(candidates).toContain('i.assignee_user_id = ?')
    expect(candidates).toContain('i.assignee_user_id IS NULL')
    expect(candidates).toContain('projects_project_members')
    expect(candidates).toContain('lp.lead_user_id = ?')
    expect(values).toContain('mem_1')
  })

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
