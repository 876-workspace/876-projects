import { describe, expect, it } from 'vitest'

import {
  compareClaudeVersions,
  newestClaudeModelKeys,
  parseClaudeModelKey,
} from './claude-family.js'

describe('Claude model keys', () => {
  it('parses release keys and rejects dated snapshots and other shapes', () => {
    expect(parseClaudeModelKey('claude-sonnet-5-6')).toEqual({
      family: 'sonnet',
      version: [5, 6],
    })
    expect(parseClaudeModelKey('claude-fable-5')).toEqual({
      family: 'fable',
      version: [5],
    })
    for (const key of [
      'claude-opus-4-1-20250805',
      'claude-sonnet-4-20250514',
      'claude-3-7-sonnet',
      'claude-pro',
      'gpt-6.2-sol',
    ])
      expect(parseClaudeModelKey(key)).toBeNull()
  })

  it('orders versions numerically, so 5-10 is newer than 5-9', () => {
    expect(compareClaudeVersions([5, 6], [5, 5])).toBeGreaterThan(0)
    expect(compareClaudeVersions([5, 10], [5, 9])).toBeGreaterThan(0)
    expect(compareClaudeVersions([5], [5, 0])).toBe(0)
    expect(compareClaudeVersions([4, 8], [5])).toBeLessThan(0)
  })

  it('picks the newest key of each family', () => {
    expect(
      newestClaudeModelKeys([
        'claude-sonnet-5-5',
        'claude-sonnet-5-6',
        'claude-sonnet-5',
        'claude-opus-4-8',
        'claude-opus-5-6',
        'claude-opus-5-5',
        'claude-haiku-4-5-20251001',
      ])
    ).toEqual({ sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-6' })
  })
})
