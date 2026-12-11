import { describe, expect, it } from 'vitest'
import {
  createIssueFilter,
  ISSUE_FILTER_MAX_CONDITIONS,
  issueFilterSchema,
  type SavedView,
} from '@876/projects/contracts'
import {
  buildProjectIssuesHref,
  buildProjectIssueViewSections,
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

describe('buildProjectIssueViewSections', () => {
  it('builds view links without status while preserving team and priority', () => {
    const saved: SavedView = {
      object: 'projects.saved-view',
      id: 'view_done',
      tenantId: 'tnt_1',
      subjectType: 'issue',
      scopeType: 'project',
      scopeId: 'prj_1',
      name: 'Finished work',
      description: null,
      filters: { v: 1, root: { kind: 'group', op: 'and', children: [] } },
      display: { layout: 'list' },
      position: 0,
      visibility: 'shared',
      ownerUserId: 'usr_1',
      createdAt: 1700000000,
      updatedAt: 1700000000,
    }
    const sections = buildProjectIssueViewSections('prj_1', [saved], {
      teamId: 'team_1',
      priority: 'high',
    })
    expect(sections[0]?.views).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          value: 'all',
          href: '/projects/prj_1/issues?team=team_1&priority=high',
        }),
        expect.objectContaining({
          value: 'mine',
          href: '/projects/prj_1/issues?view=mine&team=team_1&priority=high',
        }),
      ])
    )
    expect(sections[1]?.views).toEqual([
      {
        value: 'view_done',
        label: 'Finished work',
        href: '/projects/prj_1/issues?view=view_done&team=team_1&priority=high',
      },
    ])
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
    expect(filter?.root.children).toEqual([
      { kind: 'condition', field: 'assignee', operator: 'is', value: 'usr_1' },
      { kind: 'condition', field: 'team', operator: 'is', value: 'team_1' },
    ])
  })

  it('keeps a valid filter and rejects an invalid legacy filter', () => {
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
    expect(merged?.root.children).toHaveLength(2)
    const legacy = buildSaveableIssueFilter({
      filter: { version: 1, root: { op: 'and', children: [] } },
    })
    expect(legacy).toBeNull()
  })

  it('accepts the limit but rejects a view that would lose a condition', () => {
    const filter = createIssueFilter(
      Array.from({ length: ISSUE_FILTER_MAX_CONDITIONS }, (_, index) => ({
        kind: 'condition',
        field: 'label',
        operator: 'isAnyOf',
        value: ['label_' + index],
      }))
    )
    expect(buildSaveableIssueFilter({ filter })?.root.children).toHaveLength(
      ISSUE_FILTER_MAX_CONDITIONS
    )
    expect(buildSaveableIssueFilter({ filter, team: 'team_1' })).toBeNull()
  })
})
