import { describe, expect, it } from 'vitest'
import { humanTitleWarnings } from './planning-diagnostics.js'

describe('human title suggestions', () => {
  it.each([
    'M1: Database changes',
    'A — Editor decision',
    'Wave 3 — Freshness',
    'Part 4 review',
  ])('flags ordering in %s without changing the title', (title) => {
    expect(humanTitleWarnings(title)).toEqual([
      expect.objectContaining({ code: 'projects/human-title-sequence' }),
    ])
    expect(humanTitleWarnings(title)[0].message).toContain('preserved')
  })

  it('flags history, duplicate keys and paths without rejecting technical subjects', () => {
    expect(humanTitleWarnings('Superseded draft Wave 3')[0].code).toBe(
      'projects/human-title-history'
    )
    expect(humanTitleWarnings('plan-preview', 'plan-preview')[0].code).toBe(
      'projects/human-title-identifier'
    )
    expect(humanTitleWarnings('././page.tsx')[0].code).toBe(
      'projects/human-title-identifier'
    )
    expect(humanTitleWarnings('Support PostgreSQL connection pooling')).toEqual(
      []
    )
    expect(humanTitleWarnings('Make goal issues easy to inspect')).toEqual(
      []
    )
  })
})
