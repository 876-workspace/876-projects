import type { Issue } from './contracts.js'
import { describe, expect, it } from 'vitest'

import {
  formatIssuePriority,
  isIssueStarted,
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

describe('formatIssuePriority', () => {
  it('capitalizes the priority value', () => {
    expect(formatIssuePriority('urgent')).toBe('Urgent')
    expect(formatIssuePriority('high')).toBe('High')
    expect(formatIssuePriority('none')).toBe('None')
  })
})
