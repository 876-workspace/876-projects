import { describe, expect, it } from 'vitest'
import { issueFilterSchema } from '@876/projects/contracts'
import {
  buildProjectIssuesHref,
  buildSaveableIssueFilter,
} from './work-filter.js'

describe('buildProjectIssuesHref', () => {
  it('carries explicit status along with view, team, and priority', () => {
    expect(
      buildProjectIssuesHref('prj_1', 'mine', {
        status: 'completed',
        teamId: 'team_1',
        priority: 'high',
      })
    ).toBe(
      '/projects/prj_1/issues?view=mine&status=completed&team=team_1&priority=high'
    )
    expect(buildProjectIssuesHref('prj_1', 'all', { status: 'all' })).toBe(
      '/projects/prj_1/issues?status=all'
    )
  })
})

describe('buildSaveableIssueFilter', () => {
  it('builds a valid empty filter when nothing is applied', () => {
    const filter = buildSaveableIssueFilter({})
    expect(issueFilterSchema.safeParse(filter).success).toBe(true)
    expect(filter).toEqual({
      v: 1,
      root: { kind: 'group', op: 'and', children: [] },
    })
  })

  it('serializes My work and Team as filter conditions', () => {
    const filter = buildSaveableIssueFilter({
      assignee: 'usr_1',
      team: 'team_1',
    })
    expect(issueFilterSchema.safeParse(filter).success).toBe(true)
    expect(filter.root.children).toEqual([
      { kind: 'condition', field: 'assignee', operator: 'is', value: 'usr_1' },
      { kind: 'condition', field: 'team', operator: 'is', value: 'team_1' },
    ])
  })

  it('keeps an existing valid filter and drops an invalid legacy one', () => {
    const blocked = {
      v: 1,
      root: {
        kind: 'group',
        op: 'and',
        children: [
          { kind: 'condition', field: 'blocked', operator: 'is', value: true },
        ],
      },
    }
    const merged = buildSaveableIssueFilter({ filter: blocked, team: 't1' })
    expect(issueFilterSchema.safeParse(merged).success).toBe(true)
    expect(merged.root.children).toHaveLength(2)
    const legacy = buildSaveableIssueFilter({
      filter: { version: 1, root: { op: 'and', children: [] } },
    })
    expect(legacy.root.children).toEqual([])
  })
})
