import { describe, expect, it } from 'vitest'

import {
  issueFilterError,
  issueListFilters,
  issueListQuery,
} from './issue-list-filters.js'

const now = Date.UTC(2026, 0, 8) / 1000
const conditions = (input: Parameters<typeof issueListQuery>[0]) =>
  issueListQuery(input, now).filter?.conditions

describe('issueListQuery', () => {
  it.each([
    ['type', 'type', 'has-any', 'bug'],
    ['status', 'status', 'has-any', 'in-progress'],
    ['priority', 'priority', 'is-any-of', 'high'],
    ['workKind', 'workKind', 'is-any-of', 'design'],
    ['label', 'label', 'has-any', 'ui'],
    ['assignee', 'assignee', 'has-any', 'usr_1'],
    ['creator', 'creator', 'has-any', 'usr_1'],
    ['team', 'team', 'has-any', 'APP'],
    ['goal', 'goal', 'has-any', 'Launch'],
    ['cycle', 'cycle', 'has-any', 'active'],
    ['release', 'release', 'has-any', '1.0.0'],
    ['parent', 'parent', 'has-any', 'APP-1'],
    ['state', 'category', 'is-any-of', 'started'],
  ])('turns %s into a %s condition', (key, field, operator, value) => {
    expect(conditions({ [key]: value })).toEqual([
      { field, operator, value: [value] },
    ])
  })

  it('reads open, none and me', () => {
    expect(
      conditions({ state: 'open', goal: 'none', assignee: ['me', 'none'] })
    ).toEqual([
      {
        logic: 'or',
        conditions: [
          { field: 'assignee', operator: 'has-any', value: 'current-user' },
          { field: 'assignee', operator: 'is-empty' },
        ],
      },
      { field: 'goal', operator: 'is-empty' },
      {
        field: 'category',
        operator: 'is-any-of',
        value: ['backlog', 'unstarted', 'started'],
      },
    ])
  })

  it('reads durations, dates and seconds as inclusive instants', () => {
    expect(
      conditions({
        updatedSince: '2026-01-02T00:00:00.000Z',
        completedSince: '-P7D',
        dueBefore: now,
        blocked: false,
      })
    ).toEqual([
      {
        field: 'updatedAt',
        operator: 'after',
        value: '2026-01-01T23:59:59.000Z',
      },
      {
        field: 'completedAt',
        operator: 'after',
        value: '2025-12-31T23:59:59.000Z',
      },
      {
        field: 'dueDate',
        operator: 'before',
        value: '2026-01-08T00:00:00.000Z',
      },
      { field: 'blocked', operator: 'is', value: false },
    ])
  })

  it('reads hours and minutes as durations', () => {
    expect(
      conditions({
        createdSince: '-PT2H',
        updatedSince: '-PT30M',
      })
    ).toEqual([
      {
        field: 'createdAt',
        operator: 'after',
        value: '2026-01-07T21:59:59.000Z',
      },
      {
        field: 'updatedAt',
        operator: 'after',
        value: '2026-01-07T23:29:59.000Z',
      },
    ])
  })

  it.each(['-P1DT2H', '-PT'])('refuses unsupported duration %s', (duration) => {
    expect(() => issueListQuery({ createdSince: duration })).toThrow(
      'Expected Unix seconds, an ISO date or a duration such as -P7D or -PT2H.'
    )
  })

  it('documents the hours example on every date filter', () => {
    for (const key of [
      'createdSince',
      'updatedSince',
      'completedSince',
      'dueBefore',
    ] as const)
      expect(issueListFilters.shape[key].description).toContain(
        '-P7D or -PT2H'
      )
  })

  it('selects every Issue for conditions alone, and narrows a named view', () => {
    expect(issueListQuery({ claimed: true })).toEqual({ claimed: true })
    expect(issueListQuery({ type: 'bug' })).toMatchObject({
      view: 'system:all',
    })
    expect(issueListQuery({ type: 'bug' })).not.toHaveProperty('keepViewFilter')
    expect(issueListQuery({ view: 'Triage', type: 'bug' })).toMatchObject({
      view: 'Triage',
      keepViewFilter: true,
    })
  })

  it('lists the valid values for an unknown one', () => {
    expect(() => issueListQuery({ state: 'doing' })).toThrow(
      'Unknown state "doing". Valid values: open, backlog, unstarted, started, completed, canceled.'
    )
    expect(
      issueFilterError('status', 'in_progress', ['todo', 'in-progress']).message
    ).toContain('Did you mean in-progress?')
  })
})
