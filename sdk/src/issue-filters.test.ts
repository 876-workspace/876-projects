import { describe, expect, it } from 'vitest'

import {
  countIssueFilterConditions,
  createIssueDisplayState,
  createIssueFilter,
  createIssueViewState,
  decodeIssueDisplayParam,
  decodeIssueFilterParam,
  encodeIssueDisplayParam,
  encodeIssueFilterParam,
  ISSUE_FILTER_MAX_CONDITIONS,
  ISSUE_FILTER_MAX_JSON_BYTES,
  issueFilterMentionsField,
  issueFilterSchema,
  legacyParamsToFilter,
  parseIssueFilterJson,
  parseIssueViewState,
  serializeIssueViewState,
  type IssueFilterCondition,
} from './issue-filters.js'

function condition(
  overrides: Partial<IssueFilterCondition> = {}
): IssueFilterCondition {
  return {
    kind: 'condition',
    field: 'status',
    operator: 'is',
    value: 'todo',
    ...overrides,
  }
}

describe('issueFilterSchema', () => {
  it('accepts a nested AND/OR tree', () => {
    const filter = createIssueFilter([
      {
        kind: 'group',
        op: 'or',
        children: [
          condition({ field: 'priority', value: 'urgent' }),
          condition({
            field: 'dueDate',
            operator: 'before',
            value: 1700000000,
          }),
        ],
      },
      condition({ field: 'status', operator: 'isNot', value: 'done' }),
    ])

    expect(issueFilterSchema.safeParse(filter).success).toBe(true)
    expect(countIssueFilterConditions(filter)).toBe(3)
    expect(issueFilterMentionsField(filter, 'dueDate')).toBe(true)
    expect(issueFilterMentionsField(filter, 'label')).toBe(false)
  })

  it('rejects a fourth group level', () => {
    const deepest = createIssueFilter([condition()])
    const filter = {
      v: 1 as const,
      root: {
        kind: 'group' as const,
        op: 'and' as const,
        children: [
          {
            kind: 'group' as const,
            op: 'and' as const,
            children: [
              {
                kind: 'group' as const,
                op: 'and' as const,
                children: [deepest.root],
              },
            ],
          },
        ],
      },
    }

    expect(issueFilterSchema.safeParse(filter).success).toBe(false)
  })

  it(`rejects more than ${ISSUE_FILTER_MAX_CONDITIONS} conditions`, () => {
    const children = Array.from({ length: ISSUE_FILTER_MAX_CONDITIONS }, () =>
      condition()
    )
    const filter = createIssueFilter([
      ...children,
      { kind: 'group', op: 'and', children: [condition()] },
    ])

    expect(issueFilterSchema.safeParse(filter).success).toBe(false)
  })

  it('rejects an operator that does not belong to the field', () => {
    const filter = createIssueFilter([
      condition({ field: 'status', operator: 'before', value: 'todo' }),
    ])
    expect(issueFilterSchema.safeParse(filter).success).toBe(false)
  })

  it('rejects unknown fields and missing values', () => {
    expect(
      issueFilterSchema.safeParse({
        v: 1,
        root: {
          kind: 'group',
          op: 'and',
          children: [
            { kind: 'condition', field: 'secret', operator: 'is', value: 'x' },
          ],
        },
      }).success
    ).toBe(false)

    expect(
      issueFilterSchema.safeParse(
        createIssueFilter([condition({ value: undefined })])
      ).success
    ).toBe(false)
  })

  it('rejects a value on an empty operator and a non-boolean blocked value', () => {
    expect(
      issueFilterSchema.safeParse(
        createIssueFilter([
          condition({ field: 'assignee', operator: 'isEmpty', value: 'user_1' }),
        ])
      ).success
    ).toBe(false)
    expect(
      issueFilterSchema.safeParse(
        createIssueFilter([
          condition({ field: 'blocked', operator: 'is', value: 'true' }),
        ])
      ).success
    ).toBe(false)
  })

  it.each(['agentActive', 'needsVerification'] as const)(
    'validates the boolean values for %s',
    (field) => {
      for (const value of [true, false]) {
        const filter = createIssueFilter([condition({ field, value })])
        expect(issueFilterSchema.safeParse(filter).success).toBe(true)
      }
      const filter = createIssueFilter([condition({ field, value: 'true' })])
      expect(issueFilterSchema.safeParse(filter).success).toBe(false)
    }
  )

  it('validates the exclusive date range', () => {
    expect(
      issueFilterSchema.safeParse(
        createIssueFilter([
          condition({
            field: 'dueDate',
            operator: 'between',
            value: [20, 10],
          }),
        ])
      ).success
    ).toBe(false)
    expect(
      issueFilterSchema.safeParse(
        createIssueFilter([
          condition({
            field: 'dueDate',
            operator: 'between',
            value: [10, 20],
          }),
        ])
      ).success
    ).toBe(true)
  })
})

describe('legacyParamsToFilter', () => {
  it('translates every readable filter parameter', () => {
    const filter = legacyParamsToFilter({
      project: 'prj_1',
      assignee: 'user_1',
      creator: 'user_2',
      label: ['lbl_1', 'lbl_2'],
      status: 'todo,in-progress',
      priority: 'urgent',
      team: 'team_1',
      goalId: 'goal_1',
      typeKey: 'bug',
      parent: 'PROJ-1',
      updated_since: 1700000000,
    })

    expect(filter.root.children).toEqual(
      expect.arrayContaining([
        condition({ field: 'project', value: 'prj_1' }),
        condition({ field: 'assignee', value: 'user_1' }),
        condition({ field: 'creator', value: 'user_2' }),
        condition({
          field: 'label',
          operator: 'isAnyOf',
          value: ['lbl_1', 'lbl_2'],
        }),
        condition({
          field: 'status',
          operator: 'isAnyOf',
          value: ['todo', 'in-progress'],
        }),
        condition({ field: 'priority', value: 'urgent' }),
        condition({ field: 'team', value: 'team_1' }),
        condition({ field: 'goal', value: 'goal_1' }),
        condition({ field: 'type', value: 'bug' }),
        condition({ field: 'parent', operator: 'is', value: 'PROJ-1' }),
        condition({
          field: 'updatedAt',
          operator: 'after',
          value: 1700000000,
        }),
      ])
    )
    expect(issueFilterSchema.safeParse(filter).success).toBe(true)
  })

  it('maps "none" assignee and parent to empty operators', () => {
    const filter = legacyParamsToFilter({
      assignee: 'none',
      parent: 'none',
    })
    expect(filter.root.children).toEqual([
      { kind: 'condition', field: 'assignee', operator: 'isEmpty' },
      { kind: 'condition', field: 'parent', operator: 'none' },
    ])
  })

  it('accepts team_id and array labels', () => {
    const filter = legacyParamsToFilter({
      team_id: 'team_2',
      label: ['lbl_1,lbl_2'],
    })
    expect(filter.root.children).toEqual([
      condition({ field: 'team', value: 'team_2' }),
      condition({
        field: 'label',
        operator: 'isAnyOf',
        value: ['lbl_1', 'lbl_2'],
      }),
    ])
  })

  it('leaves query/order/pagination controls to the flat query', () => {
    const filter = legacyParamsToFilter({
      q: 'login',
      github: 'linked',
      order: 'created',
      group: 'status',
      cursor: 'iss_1',
      view: 'mine',
      archived: 'true',
    })
    expect(filter.root.children).toEqual([])
    expect(issueFilterSchema.safeParse(filter).success).toBe(true)
  })
})

describe('serialised filter state', () => {
  it('round-trips a filter through the compact URL parameter', () => {
    const filter = createIssueFilter([
      condition({ field: 'priority', value: 'urgent' }),
    ])
    const encoded = encodeIssueFilterParam(filter)
    expect(encoded).not.toContain('+')
    expect(encoded).not.toContain('/')
    expect(encoded).not.toContain('=')
    expect(decodeIssueFilterParam(encoded)).toEqual(filter)
  })

  it('falls back safely on malformed input', () => {
    expect(decodeIssueFilterParam('not base64!')).toBeNull()
    expect(decodeIssueFilterParam('eyJ2IjoyfQ')).toBeNull()
    expect(parseIssueFilterJson('{')).toBeNull()
    expect(parseIssueFilterJson('{"v":2}')).toBeNull()
  })

  it('rejects an oversized JSON filter', () => {
    const padding = 'x'.repeat(ISSUE_FILTER_MAX_JSON_BYTES + 1)
    expect(parseIssueFilterJson(`{"v":1,"root":${padding}}`)).toBeNull()
  })

  it('round-trips filter and display in one versioned view state', () => {
    const filter = createIssueFilter([
      condition({ field: 'blocked', operator: 'is', value: true }),
    ])
    const display = createIssueDisplayState({
      properties: ['identifier', 'dueDate'],
      group: 'status',
      order: 'manual',
      showSubIssues: false,
      showEmptyGroups: true,
    })
    const state = createIssueViewState({ filter, display })
    expect(parseIssueViewState(serializeIssueViewState(state))).toEqual(state)
    expect(parseIssueViewState('{')).toBeNull()
  })

  it('translates releaseId and release legacy params into a release filter condition', () => {
    const filter = legacyParamsToFilter({ releaseId: 'rel_1' })
    expect(filter.root.children).toEqual([
      { kind: 'condition', field: 'release', operator: 'is', value: 'rel_1' },
    ])
    expect(issueFilterMentionsField(filter, 'release')).toBe(true)
  })

  it('round-trips display options independently', () => {
    const display = createIssueDisplayState({ properties: ['labels'] })
    expect(decodeIssueDisplayParam(encodeIssueDisplayParam(display))).toEqual(
      display
    )
    expect(decodeIssueDisplayParam('bad!')).toBeNull()
  })
})
