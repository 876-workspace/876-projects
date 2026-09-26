import { describe, expect, it } from 'vitest'

import { resolveProjectStatusFilter } from './project-status'

describe('resolveProjectStatusFilter', () => {
  it('defaults to active when the parameter is absent', () => {
    expect(resolveProjectStatusFilter(undefined)).toBe('active')
    expect(resolveProjectStatusFilter(null)).toBe('active')
    expect(resolveProjectStatusFilter('')).toBe('active')
  })

  it('keeps every offered project status', () => {
    expect(resolveProjectStatusFilter('planned')).toBe('planned')
    expect(resolveProjectStatusFilter('active')).toBe('active')
    expect(resolveProjectStatusFilter('paused')).toBe('paused')
    expect(resolveProjectStatusFilter('completed')).toBe('completed')
    expect(resolveProjectStatusFilter('canceled')).toBe('canceled')
  })

  it('keeps all as the explicit no-filter option', () => {
    expect(resolveProjectStatusFilter('all')).toBe('all')
  })

  it('falls back to active for an unrecognised status', () => {
    expect(resolveProjectStatusFilter('bogus')).toBe('active')
  })
})
