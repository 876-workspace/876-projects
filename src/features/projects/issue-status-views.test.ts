import { describe, expect, it } from 'vitest'

import {
  ISSUE_STATUS_VIEWS,
  resolveIssueStatusIds,
} from './issue-status-views.js'

const SCOPED_STATES = [
  { id: 'st_backlog', category: 'backlog' },
  { id: 'st_todo', category: 'unstarted' },
  { id: 'st_started', category: 'started' },
  { id: 'st_done', category: 'completed' },
  { id: 'st_canceled', category: 'canceled' },
] as const

describe('resolveIssueStatusIds', () => {
  it('lists Active first and All last', () => {
    expect(ISSUE_STATUS_VIEWS[0]?.value).toBe('active')
    expect(ISSUE_STATUS_VIEWS.at(-1)?.value).toBe('all')
  })

  it('maps active to backlog, unstarted, and started states only', () => {
    expect(resolveIssueStatusIds('active', SCOPED_STATES)).toEqual([
      'st_backlog',
      'st_todo',
      'st_started',
    ])
  })

  it.each([
    ['started', ['st_started']],
    ['completed', ['st_done']],
    ['canceled', ['st_canceled']],
  ])('maps %s to its matching workflow category', (view, expected) => {
    expect(resolveIssueStatusIds(view, SCOPED_STATES)).toEqual(expected)
  })

  it('returns undefined for all so the query stays unfiltered', () => {
    expect(resolveIssueStatusIds('all', SCOPED_STATES)).toBeUndefined()
  })
})
