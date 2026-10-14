import { describe, expect, it } from 'vitest'

import {
  milestoneQueryStatus,
  resolveMilestoneStatusFilter,
} from './milestone-status'

describe('resolveMilestoneStatusFilter', () => {
  it('defaults to active when the parameter is absent', () => {
    expect(resolveMilestoneStatusFilter(undefined)).toBe('active')
    expect(resolveMilestoneStatusFilter(null)).toBe('active')
    expect(resolveMilestoneStatusFilter('')).toBe('active')
  })

  it('keeps the explicit exact-state filters', () => {
    expect(resolveMilestoneStatusFilter('completed')).toBe('completed')
    expect(resolveMilestoneStatusFilter('canceled')).toBe('canceled')
  })

  it('keeps all as the explicit no-filter option', () => {
    expect(resolveMilestoneStatusFilter('all')).toBe('all')
  })

  it('accepts open as an alias for active', () => {
    expect(resolveMilestoneStatusFilter('open')).toBe('active')
  })

  it('falls back to active for an unrecognised status', () => {
    expect(resolveMilestoneStatusFilter('bogus')).toBe('active')
  })
})

describe('milestoneQueryStatus', () => {
  it('maps the active aggregate to the open lifecycle state', () => {
    expect(milestoneQueryStatus('active')).toBe('open')
  })

  it('passes exact states through', () => {
    expect(milestoneQueryStatus('completed')).toBe('completed')
    expect(milestoneQueryStatus('canceled')).toBe('canceled')
  })

  it('drops the filter for all', () => {
    expect(milestoneQueryStatus('all')).toBeUndefined()
  })
})
