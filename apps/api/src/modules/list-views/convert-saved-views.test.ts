import { describe, expect, it } from 'vitest'

import {
  convertSavedView,
  movePreferenceKeys,
  type SavedViewSource,
} from './convert-saved-views.js'

const source = (over: Partial<SavedViewSource>): SavedViewSource => ({
  id: 'sv_1',
  tenantId: 'tn_1',
  subjectType: 'issue',
  scopeType: 'tenant',
  scopeId: null,
  name: 'My view',
  description: null,
  filters: { v: 1, root: { kind: 'group', op: 'and', children: [] } },
  display: {},
  visibility: 'personal',
  ownerUserId: 'user_1',
  createdAt: 1n,
  updatedAt: 2n,
  ...over,
})

const converted = (over: Partial<SavedViewSource>) => {
  const result = convertSavedView(source(over))
  expect(result.reason).toBeNull()
  return result.data!
}

describe('convertSavedView', () => {
  it('keeps an Issue view with its ID, owner, conditions and display', () => {
    const view = converted({
      visibility: 'shared',
      filters: {
        v: 1,
        root: {
          kind: 'group',
          op: 'and',
          children: [
            {
              kind: 'condition',
              field: 'priority',
              operator: 'isNot',
              value: 'low',
            },
            {
              kind: 'condition',
              field: 'assignee',
              operator: 'is',
              value: 'user_2',
            },
            { kind: 'condition', field: 'parent', operator: 'none' },
            {
              kind: 'condition',
              field: 'dueDate',
              operator: 'before',
              value: 1_700_000_000,
            },
          ],
        },
      },
      display: {
        layout: 'board',
        groupBy: 'status',
        orderBy: 'priority',
        properties: ['identifier', 'status', 'unknown'],
      },
    })
    expect(view).toMatchObject({
      id: 'sv_1',
      resourceKey: 'projects.issues',
      visibility: 'organization',
      description: '',
      projectId: null,
      definition: {
        filter: {
          logic: 'and',
          conditions: [
            { field: 'priority', operator: 'is-none-of', value: ['low'] },
            { field: 'assignee', operator: 'has-any', value: ['user_2'] },
            { field: 'parent', operator: 'is-empty' },
            {
              field: 'dueDate',
              operator: 'before',
              value: '2023-11-14T22:13:20.000Z',
            },
          ],
        },
        sort: [{ field: 'priority', direction: 'asc' }],
        columns: ['identifier', 'title', 'status'],
        display: { layout: 'board', groupBy: 'status' },
      },
    })
  })

  it('converts a Project view and turns a Team scope into a condition', () => {
    const view = converted({
      subjectType: 'project',
      scopeType: 'team',
      scopeId: 'team_1',
      filters: {
        v: 1,
        status: ['active'],
        overdue: true,
        maxUpdateAgeDays: 7,
      },
    })
    expect(view.resourceKey).toBe('projects.projects')
    expect(view.definition.filter).toEqual({
      logic: 'and',
      conditions: [
        { field: 'team', operator: 'has-any', value: ['team_1'] },
        { field: 'status', operator: 'is-any-of', value: ['active'] },
        { field: 'overdue', operator: 'is', value: true },
        { field: 'updatedWithinDays', operator: 'equals', value: 7 },
      ],
    })
  })

  it('converts an Initiative view, search text included', () => {
    const view = converted({
      subjectType: 'initiative',
      filters: {
        v: 1,
        health: ['at-risk'],
        teamId: ['team_1'],
        q: 'launch',
        targetDateFrom: 0,
        targetDateTo: 86_400,
      },
    })
    expect(view.definition.filter).toEqual({
      logic: 'and',
      conditions: [
        { field: 'health', operator: 'is-any-of', value: ['at-risk'] },
        { field: 'leadTeam', operator: 'has-any', value: ['team_1'] },
        {
          field: 'targetDate',
          operator: 'between',
          value: ['1970-01-01T00:00:00.000Z', '1970-01-02T00:00:00.000Z'],
        },
        { field: 'name', operator: 'contains', value: 'launch' },
      ],
    })
  })

  it('converts a Plan view in a Project', () => {
    const view = converted({
      subjectType: 'plan',
      scopeType: 'project',
      scopeId: 'prj_1',
      filters: { v: 1, status: 'all', goalId: 'ms_1' },
    })
    expect(view).toMatchObject({
      resourceKey: 'projects.plans',
      projectId: 'prj_1',
      definition: {
        filter: {
          logic: 'and',
          conditions: [{ field: 'goal', operator: 'has-any', value: ['ms_1'] }],
        },
      },
    })
  })

  it.each([
    [{ subjectType: 'report' }, 'report views stay where they are.'],
    [
      { scopeType: 'initiative', scopeId: 'ini_1' },
      'Its initiative scope has no matching view field.',
    ],
    [{ filters: { nonsense: true } }, 'Its stored filter is not valid.'],
    [
      { subjectType: 'project', filters: { v: 1, q: 'x' } },
      'Its search text has no matching view field.',
    ],
  ])('says why it cannot convert %o', (over, reason) => {
    expect(convertSavedView(source(over))).toEqual({ data: null, reason })
  })
})

describe('movePreferenceKeys', () => {
  const choice = (
    defaultViewRef: string | null,
    ...favoriteViewRefs: string[]
  ) => ({ defaultViewRef, favoriteViewRefs })

  it('copies the old keys to the new ones and keeps them', () => {
    const stored = {
      'issues.status': choice('system:workspace', 'saved:a'),
      'project-issues.status': choice('system:mine', 'saved:a', 'saved:b'),
      'plans.status.project': choice(null, 'saved:c'),
    }
    const next = movePreferenceKeys(stored)!
    expect(next['projects.issues']).toEqual(
      choice('system:all', 'saved:a', 'saved:b')
    )
    expect(next['projects.plans']).toEqual(choice(null, 'saved:c'))
    expect(next['issues.status']).toEqual(stored['issues.status'])
  })

  it('changes nothing the second time', () => {
    const once = movePreferenceKeys({ 'goals.status': choice(null) })
    expect(once).not.toBeNull()
    expect(movePreferenceKeys(once)).toBeNull()
  })
})
