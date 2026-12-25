import { describe, expect, it, vi } from 'vitest'

const countGoals = vi.hoisted(() => vi.fn())
vi.mock('../../db/index.js', () => ({
  prisma: { goal: { count: countGoals } },
}))

import {
  countOpenGoals,
  executionMetricSql,
  issueMetricSql,
  projectWhere,
} from './statistics.repository.js'
import type { CalcInput } from './statistics.types.js'

const base: CalcInput = {
  tenantId: 'ten_1',
  scope: { type: 'organization' },
  access: null,
  now: 1_700_000_000,
  window: null,
  spine: null,
  breakdown: null,
  limit: 10,
  filters: {},
}
const window = { from: 1_000, to: 2_000 }

const text = (sql: { sql: string }) => sql.sql.replace(/\s+/g, ' ')

describe('open Goal access', () => {
  it('returns zero for a Project outside the caller’s readable Projects', async () => {
    const result = await countOpenGoals({
      ...base,
      scope: { type: 'project', id: 'prj_private' },
      access: {
        projectIds: ['prj_public'],
        allowShared: false,
        teamIds: undefined,
      },
    })

    expect(result).toEqual({ value: 0, series: null, breakdown: null })
    expect(countGoals).not.toHaveBeenCalled()
  })

  it('counts open Goals in a Project the restricted caller can read', async () => {
    countGoals.mockResolvedValueOnce(3)
    const result = await countOpenGoals({
      ...base,
      scope: { type: 'project', id: 'prj_public' },
      access: {
        projectIds: ['prj_public'],
        allowShared: false,
        teamIds: undefined,
      },
    })

    expect(result).toEqual({ value: 3, series: null, breakdown: null })
    expect(countGoals).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        deletedAt: null,
        status: 'open',
        projectId: 'prj_public',
      },
    })
  })
})

describe('issue metric SQL', () => {
  it('counts non-deleted open Issues by workflow category, never by status key', () => {
    const sql = text(issueMetricSql(base, 'open').total)
    expect(sql).toContain('count(*)::int')
    expect(sql).toContain('i.deleted_at IS NULL')
    expect(sql).toContain('JOIN projects_workflow_states ws')
    expect(sql).toContain('ws.category = ANY(')
    expect(sql).not.toMatch(/i\.status/)
    expect(issueMetricSql(base, 'open').total.values).toContainEqual([
      'backlog',
      'unstarted',
      'started',
    ])
  })

  it.each([
    ['project', 'i.project_id ='],
    ['goal', 'i.goal_id ='],
    ['team', 'i.team_id ='],
    ['user', 'i.assignee_user_id ='],
  ] as const)('limits a %s scope', (type, fragment) => {
    const query = issueMetricSql(
      { ...base, scope: { type, id: 'x_1' } },
      'open'
    )
    expect(text(query.total)).toContain(fragment)
    expect(query.total.values).toContain('x_1')
  })

  it('no longer reads blocks relations for a blocked Issue', () => {
    const sql = text(issueMetricSql(base, 'blocked').total)
    expect(sql).not.toContain('projects_issue_relations')
  })

  it('reads a blocked Issue as the successor of an open dependency predecessor', () => {
    const sql = text(issueMetricSql(base, 'blocked').total)
    expect(sql).toContain('projects_issue_dependencies d')
    expect(sql).toContain('d.successor_issue_id = i.id')
    expect(sql).toContain('predecessor.id = d.predecessor_issue_id')
    expect(sql).toContain('predecessor.deleted_at IS NULL')
    expect(sql).toContain('predecessor_state.category = ANY(')
  })

  it('holds a successor by its satisfiedWhen rule and lets a canceled predecessor go', () => {
    const sql = text(issueMetricSql(base, 'blocked').total)
    expect(sql).toContain('CASE d.satisfied_when')
    expect(sql).toContain("predecessor_state.category <> 'canceled'")
    expect(sql).toContain("l.kind = 'pull-request'")
    expect(sql).toContain("l.state = 'merged' OR cp.state = 'merged'")
    expect(sql).toContain("l.kind IN ('deploy', 'deployment')")
    expect(sql).toContain('e.accepted')
  })

  it.each([
    'open',
    'in-progress',
    'blocked',
    'overdue',
    'due-soon',
    'unassigned',
    'unestimated',
    'created',
    'completed',
  ] as const)('excludes archived Issues from the %s metric', (predicate) => {
    const sql = text(issueMetricSql({ ...base, window }, predicate).total)
    expect(sql).toContain('i.archived_at IS NULL')
    expect(sql).toContain('i.deleted_at IS NULL')
  })

  it('uses now for overdue and a seven day span for due soon', () => {
    const overdue = issueMetricSql(base, 'overdue').total
    expect(text(overdue)).toContain('i.due_date < ')
    expect(overdue.values).toContain(base.now)
    const soon = issueMetricSql(base, 'due-soon').total
    expect(soon.values).toContain(base.now)
    expect(soon.values).toContain(base.now + 7 * 86_400)
  })

  it('counts unassigned and unestimated Issues', () => {
    expect(text(issueMetricSql(base, 'unassigned').total)).toContain(
      'i.assignee_user_id IS NULL'
    )
    expect(text(issueMetricSql(base, 'unestimated').total)).toContain(
      'i.estimate IS NULL'
    )
  })

  it('windows created and completed on their own date field', () => {
    const created = text(issueMetricSql({ ...base, window }, 'created').total)
    expect(created).toContain('i.created_at >=')
    const completed = text(
      issueMetricSql({ ...base, window }, 'completed').total
    )
    expect(completed).toContain("ws.category = 'completed'")
    expect(completed).toContain('i.completed_at >=')
  })

  it('needs a window for a flow metric', () =>
    expect(() => issueMetricSql(base, 'created')).toThrow(/window/))

  it('buckets a series with width_bucket over the spine edges', () => {
    const spine = [
      { start: 1_000, end: 1_500 },
      { start: 1_500, end: 2_000 },
    ]
    const query = issueMetricSql({ ...base, window, spine }, 'created').series(
      spine
    )
    expect(text(query)).toContain('width_bucket(i.created_at')
    expect(query.values).toContainEqual([1_000, 1_500, 2_000])
  })

  it('limits a restricted caller to readable Projects and permitted workspace Issues', () => {
    const query = issueMetricSql(
      {
        ...base,
        access: {
          projectIds: ['prj_1'],
          allowShared: true,
          teamIds: ['team_1'],
        },
      },
      'open'
    ).total
    const sql = text(query)
    expect(sql).toContain('i.project_id = ANY(')
    expect(sql).toContain('i.project_id IS NULL')
    expect(sql).toContain('i.team_id IS NULL OR i.team_id = ANY(')
    expect(query.values).toContainEqual(['prj_1'])
    expect(query.values).toContainEqual(['team_1'])
  })

  it('hides workspace Issues from a caller who may not read them', () => {
    const sql = text(
      issueMetricSql(
        {
          ...base,
          access: { projectIds: [], allowShared: false, teamIds: undefined },
        },
        'open'
      ).total
    )
    expect(sql).toContain('FALSE')
  })

  it('breaks down by status category or priority and applies filters', () => {
    const query = issueMetricSql(
      { ...base, filters: { priority: 'high' } },
      'open'
    )
    expect(text(query.breakdown('status-category'))).toContain(
      'ws.category AS key'
    )
    expect(text(query.breakdown('priority'))).toContain('i.priority AS key')
    expect(text(query.total)).toContain('i.priority =')
    expect(() => query.breakdown('colour')).toThrow(/Unknown breakdown/)
    expect(() =>
      issueMetricSql({ ...base, filters: { colour: 'red' } }, 'open')
    ).toThrow(/Unknown filter/)
  })
})

describe('execution metric SQL', () => {
  it('counts what broke, not what was canceled, interrupted or out of quota (PROJ-351)', () => {
    const query = executionMetricSql({ ...base, window }).total
    expect(text(query)).toContain('e.finished_at >=')
    expect(text(query)).toContain("e.status IN ('failed', 'killed')")
    expect(text(query)).not.toContain('quota-exhausted')
    const [stopped, broke] = query.values.filter(
      (value): value is string =>
        typeof value === 'string' && value.startsWith('^(')
    )
    // A stopped or quota-bound end never counts, whatever its status.
    expect(new RegExp(stopped!).test('usage-limit: weekly')).toBe(true)
    expect(new RegExp(stopped!).test('canceled')).toBe(true)
    // An interrupted session counts only when its end reason names a fault.
    expect(new RegExp(broke!).test('lost: no heartbeat')).toBe(true)
    expect(new RegExp(broke!).test('Taken over by Execution agex_1')).toBe(
      false
    )
  })

  it('reads the project and user from the Run', () => {
    expect(
      text(
        executionMetricSql({
          ...base,
          window,
          scope: { type: 'user', id: 'user_1' },
        }).total
      )
    ).toContain('r.created_by_user_id =')
    expect(
      text(
        executionMetricSql({
          ...base,
          window,
          scope: { type: 'project', id: 'prj_1' },
        }).total
      )
    ).toContain('r.project_id =')
  })

  it('limits a restricted caller to readable Projects', () => {
    const query = executionMetricSql({
      ...base,
      window,
      access: {
        projectIds: ['prj_1'],
        allowShared: false,
        teamIds: undefined,
      },
    }).total
    expect(text(query)).toContain('r.project_id = ANY(')
    expect(query.values).toContainEqual(['prj_1'])
  })

  it('rejects a scope Executions do not have', () =>
    expect(() =>
      executionMetricSql({
        ...base,
        window,
        scope: { type: 'goal', id: 'g_1' },
      })
    ).toThrow(/no goal scope/))
})

describe('project filters', () => {
  it('counts planned and active, non-archived Projects', () =>
    expect(projectWhere(base, 'active')).toEqual({
      tenantId: 'ten_1',
      archivedAt: null,
      status: { in: ['planned', 'active'] },
    }))

  it('counts at-risk and off-track Projects that are not finished', () =>
    expect(projectWhere(base, 'at-risk')).toEqual({
      tenantId: 'ten_1',
      archivedAt: null,
      status: { notIn: ['completed', 'canceled'] },
      health: { in: ['at-risk', 'off-track'] },
    }))

  it('limits a team scope to the Projects the Team owns and a restricted caller to readable ones', () => {
    const where = projectWhere(
      {
        ...base,
        scope: { type: 'team', id: 'team_1' },
        access: {
          projectIds: ['prj_1'],
          allowShared: false,
          teamIds: undefined,
        },
      },
      'active'
    )
    expect(where.AND).toEqual([
      {
        teams: {
          some: { tenantId: 'ten_1', teamId: 'team_1', role: 'lead' },
        },
      },
      { id: { in: ['prj_1'] } },
    ])
  })

  it('keeps a status filter inside the counted statuses', () => {
    const where = projectWhere(
      { ...base, filters: { status: 'paused' } },
      'active'
    )
    expect(where.status).toBe('paused')
    expect(where.AND).toEqual([{ status: { in: ['planned', 'active'] } }])
  })
})
