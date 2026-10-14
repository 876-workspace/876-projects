import { describe, expect, it } from 'vitest'

import { resolveIssueStatusFilter } from './issue-status'

describe('resolveIssueStatusFilter', () => {
  it('defaults to active when the parameter is absent', () => {
    expect(resolveIssueStatusFilter(undefined)).toBe('active')
    expect(resolveIssueStatusFilter(null)).toBe('active')
    expect(resolveIssueStatusFilter('')).toBe('active')
  })

  it('keeps every offered issue status', () => {
    expect(resolveIssueStatusFilter('backlog')).toBe('backlog')
    expect(resolveIssueStatusFilter('todo')).toBe('todo')
    expect(resolveIssueStatusFilter('in-progress')).toBe('in-progress')
    expect(resolveIssueStatusFilter('in-review')).toBe('in-review')
    expect(resolveIssueStatusFilter('done')).toBe('done')
    expect(resolveIssueStatusFilter('canceled')).toBe('canceled')
  })

  it('keeps active and all as explicit options', () => {
    expect(resolveIssueStatusFilter('active')).toBe('active')
    expect(resolveIssueStatusFilter('all')).toBe('all')
  })

  it('falls back to active for an unrecognised status', () => {
    expect(resolveIssueStatusFilter('bogus')).toBe('active')
  })
})
