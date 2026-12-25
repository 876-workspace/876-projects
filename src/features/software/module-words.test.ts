import { describe, expect, it } from 'vitest'
import { moduleBookFixture } from './module-book-fixture'
import { availableTabs, parseTab } from './module-words'

describe('availableTabs', () => {
  it('leaves out tabs with nothing in them', () => {
    const empty = moduleBookFixture({
      understanding: {
        ...moduleBookFixture().understanding,
        statements: [],
        issues: [],
        changes: [],
      },
    })
    expect(availableTabs(empty)).toEqual(['overview'])
    expect(availableTabs(moduleBookFixture())).toEqual([
      'overview',
      'rules',
      'history',
    ])
    expect(parseTab('settings', ['overview', 'rules'])).toBe('overview')
    expect(parseTab('rules', ['overview', 'rules'])).toBe('rules')
  })
})
