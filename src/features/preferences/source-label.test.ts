import { describe, expect, it } from 'vitest'
import { sourceLabel } from './source-label.js'

describe('sourceLabel', () => {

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
