import { describe, expect, it } from 'vitest'

import { resolveCycleStatusFilter } from './cycle-status'

describe('resolveCycleStatusFilter', () => {
  it('defaults to active when the parameter is absent', () => {
    expect(resolveCycleStatusFilter(undefined)).toBe('active')
    expect(resolveCycleStatusFilter(null)).toBe('active')
    expect(resolveCycleStatusFilter('')).toBe('active')
  })

  it('keeps every offered cycle status', () => {
    expect(resolveCycleStatusFilter('upcoming')).toBe('upcoming')
    expect(resolveCycleStatusFilter('active')).toBe('active')
    expect(resolveCycleStatusFilter('completed')).toBe('completed')
  })

  it('keeps all as the explicit no-filter option', () => {
    expect(resolveCycleStatusFilter('all')).toBe('all')
  })

  it('falls back to active for an unrecognised status', () => {
    expect(resolveCycleStatusFilter('bogus')).toBe('active')
  })
})
