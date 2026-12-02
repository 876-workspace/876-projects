import type { Issue } from './contracts.js'
import { describe, expect, it } from 'vitest'

import {
  formatIssuePriority,
  isIssueActiveWork,
  isIssueStarted,
  isStandingIssue,
  isIssueTerminal,
} from './issue-state.js'

function issue(
  overrides: Omit<Partial<Issue>, 'state'> & {
    state?: Pick<NonNullable<Issue['state']>, 'category'> | null
  }
): Issue {
  return {
    status: 'todo',
    ...overrides,
  } as Issue
}

describe('isIssueTerminal', () => {
  it('reads the workflow category first', () => {
    expect(isIssueTerminal(issue({ state: { category: 'completed' } }))).toBe(
      true
    )
    expect(isIssueTerminal(issue({ state: { category: 'canceled' } }))).toBe(
      true
    )
    expect(isIssueTerminal(issue({ state: { category: 'started' } }))).toBe(
      false
    )
  })

  it('falls back to the legacy status', () => {
    expect(isIssueTerminal(issue({ status: 'done' }))).toBe(true)
    expect(isIssueTerminal(issue({ status: 'canceled' }))).toBe(true)
    expect(isIssueTerminal(issue({ status: 'in-progress' }))).toBe(false)
  })
})

describe('isIssueStarted', () => {
  it('reads the workflow category first', () => {
    expect(isIssueStarted(issue({ state: { category: 'started' } }))).toBe(true)
    expect(isIssueStarted(issue({ state: { category: 'completed' } }))).toBe(
      false
    )
  })

  it('falls back to the legacy status', () => {
    expect(isIssueStarted(issue({ status: 'in-progress' }))).toBe(true)
    expect(isIssueStarted(issue({ status: 'in-review' }))).toBe(true)
    expect(isIssueStarted(issue({ status: 'todo' }))).toBe(false)
  })
})

describe('isIssueActiveWork', () => {
  it('lists an in-progress Issue and any Issue a live session holds', () => {
    expect(isIssueActiveWork(issue({ status: 'in-progress' }), false)).toBe(true)
    expect(isIssueActiveWork(issue({ status: 'in-review' }), true)).toBe(true)
    expect(isIssueActiveWork(issue({ status: 'todo' }), true)).toBe(true)
  })

  it('skips review without a live session, finished work and the standing bucket', () => {
    expect(isIssueActiveWork(issue({ status: 'in-review' }), false)).toBe(false)
    expect(isIssueActiveWork(issue({ status: 'todo' }), false)).toBe(false)
    expect(isIssueActiveWork(issue({ status: 'done' }), true)).toBe(false)
    const bucket = issue({
      status: 'in-progress',
      creatorActorId: 'agent-sessions:standing',
    })
    expect(isStandingIssue(bucket)).toBe(true)
    expect(isIssueActiveWork(bucket, true)).toBe(false)
  })
})

describe('formatIssuePriority', () => {
  it('capitalizes the priority value', () => {
    expect(formatIssuePriority('urgent')).toBe('Urgent')
    expect(formatIssuePriority('high')).toBe('High')
    expect(formatIssuePriority('none')).toBe('None')
  })
})
