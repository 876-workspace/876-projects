import { describe, expect, it } from 'vitest'
import { sourceLabel } from './source-label.js'

describe('sourceLabel', () => {
  it('returns Default for default', () => {
    expect(sourceLabel({ source: 'default', lockedBy: null })).toBe('Default')
  })

  it('returns Organization for organization', () => {
    expect(sourceLabel({ source: 'organization', lockedBy: null })).toBe(
      'Organization'
    )
  })

  it('returns Team for team', () => {
    expect(sourceLabel({ source: 'team', lockedBy: null })).toBe('Team')
  })

  it('returns This project for project', () => {
    expect(sourceLabel({ source: 'project', lockedBy: null })).toBe(
      'This project'
    )
  })

  it('returns You for user', () => {
    expect(sourceLabel({ source: 'user', lockedBy: null })).toBe('You')
  })

  it('returns Your plan for edition', () => {
    expect(sourceLabel({ source: 'edition', lockedBy: null })).toBe('Your plan')
  })

  it('appends · locked when lockedBy is set', () => {
    expect(sourceLabel({ source: 'default', lockedBy: 'organization' })).toBe(
      'Default · locked'
    )
    expect(sourceLabel({ source: 'organization', lockedBy: 'edition' })).toBe(
      'Organization · locked'
    )
    expect(sourceLabel({ source: 'team', lockedBy: 'organization' })).toBe(
      'Team · locked'
    )
    expect(sourceLabel({ source: 'project', lockedBy: 'organization' })).toBe(
      'This project · locked'
    )
    expect(sourceLabel({ source: 'user', lockedBy: 'project' })).toBe(
      'You · locked'
    )
    expect(sourceLabel({ source: 'edition', lockedBy: 'edition' })).toBe(
      'Your plan · locked'
    )
  })
})
