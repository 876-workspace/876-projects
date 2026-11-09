import { describe, expect, it } from 'vitest'
import { parseQuotaReset } from './quota.js'

describe('parseQuotaReset', () => {
  it('parses literal cases specified in brief §D', () => {
    const now = 1762640000 // Fixed epoch second baseline

    // 1. Compound duration: Resets in 160h28m
    const text1 =
      'RESOURCE_EXHAUSTED (429): Individual quota reached for model … Resets in 160h28m'
    const expected1 = now + 160 * 3600 + 28 * 60
    expect(parseQuotaReset(text1, now)).toBe(expected1)

    // 2. Try again in 3 hours
    const text2 = 'try again in 3 hours'
    const expected2 = now + 3 * 3600
    expect(parseQuotaReset(text2, now)).toBe(expected2)

    // 3. Retry after 120 seconds
    const text3 = 'retry after 120 seconds'
    const expected3 = now + 120
    expect(parseQuotaReset(text3, now)).toBe(expected3)

    // 4. Retry-After: 120 header
    const text4 = 'Retry-After: 120'
    const expected4 = now + 120
    expect(parseQuotaReset(text4, now)).toBe(expected4)

    // 5. ISO timestamp: resets at 2026-11-08T22:35:00Z
    const text5 = 'resets at 2026-11-08T22:35:00Z'
    const expected5 = Math.floor(Date.parse('2026-11-08T22:35:00Z') / 1000)
    expect(parseQuotaReset(text5, now)).toBe(expected5)

    // 6. Time of day: limit resets at 5:00 PM UTC
    // 5:00 PM UTC = 17:00:00 UTC
    // Let now be 2026-11-08T12:00:00Z
    const noonUtc = Math.floor(Date.parse('2026-11-08T12:00:00Z') / 1000)
    const text6 = 'limit resets at 5:00 PM UTC'
    const expected6 = Math.floor(Date.parse('2026-11-08T17:00:00Z') / 1000)
    expect(parseQuotaReset(text6, noonUtc)).toBe(expected6)

    // And if now is already past 5:00 PM UTC, roll to next day's 17:00:00 UTC
    const pastNoonUtc = Math.floor(Date.parse('2026-11-08T18:00:00Z') / 1000)
    const expected6NextDay = Math.floor(
      Date.parse('2026-11-09T17:00:00Z') / 1000
    )
    expect(parseQuotaReset(text6, pastNoonUtc)).toBe(expected6NextDay)

    // 7. No match -> null
    expect(parseQuotaReset('An unrelated error occurred', now)).toBeNull()
    expect(parseQuotaReset('', now)).toBeNull()
  })

  it('handles variations in minutes and hours formatting', () => {
    const now = 1000000
    expect(parseQuotaReset('Resets in 45m', now)).toBe(now + 45 * 60)
    expect(parseQuotaReset('resets in 2h', now)).toBe(now + 2 * 3600)
    expect(parseQuotaReset('resets in 30s', now)).toBe(now + 30)
    expect(parseQuotaReset('try again in 15 minutes', now)).toBe(now + 15 * 60)
    expect(parseQuotaReset('retry after 10 mins', now)).toBe(now + 10 * 60)
  })
})
