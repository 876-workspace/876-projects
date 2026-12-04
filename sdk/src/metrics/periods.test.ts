import { describe, expect, it } from 'vitest'

import {
  bucketBoundaries,
  MAX_SERIES_BUCKETS,
  pickGranularity,
  resolveComparison,
  resolvePeriod,
  zonedMidnightToUnixSeconds,
  type Granularity,
  type RelativePeriodKey,
} from './periods.js'

const jamaica = 'America/Jamaica'
const now = Date.UTC(2026, 8, 11, 17) / 1000
const options = {
  timezone: jamaica,
  now,
}
const epoch = (year: number, month: number, day: number, hour = 5) =>
  Date.UTC(year, month - 1, day, hour) / 1000

describe('resolvePeriod', () => {
  it('resolves today', () =>
    expect(resolvePeriod('today', options)).toEqual({
      from: epoch(2026, 9, 11),
      to: epoch(2026, 9, 12),
    }))
  it('resolves yesterday', () =>
    expect(resolvePeriod('yesterday', options)).toEqual({
      from: epoch(2026, 9, 10),
      to: epoch(2026, 9, 11),
    }))
  it('resolves this week from Monday', () =>
    expect(resolvePeriod('this-week', options)).toEqual({
      from: epoch(2026, 9, 7),
      to: epoch(2026, 9, 14),
    }))
  it('resolves previous week', () =>
    expect(resolvePeriod('previous-week', options)).toEqual({
      from: epoch(2026, 8, 31),
      to: epoch(2026, 9, 7),
    }))
  it('resolves this month', () =>
    expect(resolvePeriod('this-month', options)).toEqual({
      from: epoch(2026, 9, 1),
      to: epoch(2026, 10, 1),
    }))
  it('resolves previous month', () =>
    expect(resolvePeriod('previous-month', options)).toEqual({
      from: epoch(2026, 8, 1),
      to: epoch(2026, 9, 1),
    }))
  it('resolves this quarter', () =>
    expect(resolvePeriod('this-quarter', options)).toEqual({
      from: epoch(2026, 7, 1),
      to: epoch(2026, 10, 1),
    }))
  it('resolves previous quarter', () =>
    expect(resolvePeriod('previous-quarter', options)).toEqual({
      from: epoch(2026, 4, 1),
      to: epoch(2026, 7, 1),
    }))
  it('resolves this year', () =>
    expect(resolvePeriod('this-year', options)).toEqual({
      from: epoch(2026, 1, 1),
      to: epoch(2027, 1, 1),
    }))
  it('resolves previous year', () =>
    expect(resolvePeriod('previous-year', options)).toEqual({
      from: epoch(2025, 1, 1),
      to: epoch(2026, 1, 1),
    }))
  it('resolves year to date through tomorrow', () =>
    expect(resolvePeriod('year-to-date', options)).toEqual({
      from: epoch(2026, 1, 1),
      to: epoch(2026, 9, 12),
    }))
  it('returns a valid custom range unchanged', () =>
    expect(resolvePeriod('custom', { ...options, from: 100, to: 200 })).toEqual(
      { from: 100, to: 200 }
    ))
  it('rejects a custom range without from', () =>
    expect(() => resolvePeriod('custom', { ...options, to: 200 })).toThrow(
      RangeError
    ))
  it('rejects a custom range without to', () =>
    expect(() => resolvePeriod('custom', { ...options, from: 100 })).toThrow(
      RangeError
    ))
  it('rejects an inverted custom range', () =>
    expect(() =>
      resolvePeriod('custom', { ...options, from: 200, to: 100 })
    ).toThrow(RangeError))
  it('handles the spring DST transition in New York', () => {
    const range = resolvePeriod('today', {
      ...options,
      timezone: 'America/New_York',
      now: Date.UTC(2026, 2, 8, 16) / 1000,
    })
    expect(range).toEqual({
      from: Date.UTC(2026, 2, 8, 5) / 1000,
      to: Date.UTC(2026, 2, 9, 4) / 1000,
    })
  })
  it('handles the fall DST transition in New York', () => {
    const range = resolvePeriod('today', {
      ...options,
      timezone: 'America/New_York',
      now: Date.UTC(2026, 10, 1, 17) / 1000,
    })
    expect(range).toEqual({
      from: Date.UTC(2026, 10, 1, 4) / 1000,
      to: Date.UTC(2026, 10, 2, 5) / 1000,
    })
  })
  it('crosses the December quarter boundary', () => {
    const range = resolvePeriod('this-quarter', {
      ...options,
      now: Date.UTC(2026, 11, 20, 17) / 1000,
    })
    expect(range).toEqual({ from: epoch(2026, 10, 1), to: epoch(2027, 1, 1) })
  })
})

const newYork = 'America/New_York'
const local = (timezone: string, year: number, month: number, day: number) =>
  zonedMidnightToUnixSeconds({ year, month, day }, timezone)

describe('rolling periods', () => {
  it('resolves last-24-hours from now', () =>
    expect(resolvePeriod('last-24-hours', options)).toEqual({
      from: now - 86400,
      to: now,
    }))
  it.each(['last-7-days', 'last-30-days', 'last-90-days'] as const)(
    'resolves %s in Jamaica',
    (key) => {
      const days = Number(key.split('-')[1])
      expect(resolvePeriod(key, options)).toEqual({
        from: epoch(2026, 9, 11 - (days - 1)),
        to: epoch(2026, 9, 12),
      })
    }
  )
  it('resolves last-12-months across a year boundary', () =>
    expect(
      resolvePeriod('last-12-months', { ...options, now: epoch(2026, 2, 10) })
    ).toEqual({ from: epoch(2025, 3, 1), to: epoch(2026, 3, 1) }))
  it('resolves last-7-days across a New York DST change', () => {
    const march = Date.UTC(2026, 2, 10, 16) / 1000
    const period = resolvePeriod('last-7-days', {
      timezone: newYork,
      now: march,
    })
    expect(period).toEqual({
      from: local(newYork, 2026, 3, 4),
      to: local(newYork, 2026, 3, 11),
    })
    // Mar 8 is 23 hours long, so the window is an hour shorter than 7 days.
    expect(period.to - period.from).toBe(7 * 86400 - 3600)
  })
  it('resolves last-12-months in New York', () =>
    expect(
      resolvePeriod('last-12-months', {
        timezone: newYork,
        now: Date.UTC(2026, 0, 15, 12) / 1000,
      })
    ).toEqual({
      from: local(newYork, 2025, 2, 1),
      to: local(newYork, 2026, 2, 1),
    }))
})

describe('resolveComparison', () => {
  const compare = (
    period: RelativePeriodKey,
    mode: 'previous-period' | 'same-period-last-year',
    at = now,
    timezone = jamaica
  ) => {
    const window = resolvePeriod(period, {
      timezone,
      now: at,
    })
    return resolveComparison({
      period,
      window,
      mode,
      timezone,
      now: at,
    })
  }

  it('compares a finished this-month with the previous month', () => {
    const late = epoch(2026, 9, 30, 20)
    expect(compare('previous-month', 'previous-period', late)).toEqual({
      from: epoch(2026, 7, 1),
      to: epoch(2026, 8, 1),
    })
  })
  it('compares only the elapsed span of a running this-month', () => {
    expect(compare('this-month', 'previous-period')).toEqual({
      from: epoch(2026, 8, 1),
      to: epoch(2026, 8, 1) + (now - epoch(2026, 9, 1)),
    })
  })
  it('compares last-7-days with the 7 days before', () =>
    expect(compare('last-7-days', 'previous-period')).toEqual({
      from: epoch(2026, 8, 29),
      to: epoch(2026, 8, 29) + (now - epoch(2026, 9, 5)),
    }))
  it('compares last-24-hours with the 24 hours before', () =>
    expect(compare('last-24-hours', 'previous-period')).toEqual({
      from: now - 2 * 86400,
      to: now - 86400,
    }))
  it('compares a custom range with the same number of days before', () => {
    const window = { from: epoch(2026, 6, 10), to: epoch(2026, 6, 20) }
    expect(
      resolveComparison({
        period: 'custom',
        window,
        mode: 'previous-period',
        timezone: jamaica,
        now,
      })
    ).toEqual({ from: epoch(2026, 5, 31), to: epoch(2026, 6, 10) })
  })
  it('keeps zoned days across DST for a rolling window', () => {
    const at = Date.UTC(2026, 2, 20, 16) / 1000
    expect(compare('last-7-days', 'previous-period', at, newYork)).toEqual({
      from: local(newYork, 2026, 3, 7),
      to: local(newYork, 2026, 3, 7) + (at - local(newYork, 2026, 3, 14)),
    })
  })
  it('compares year-to-date with the same span last year', () => {
    expect(compare('year-to-date', 'previous-period')).toEqual({
      from: epoch(2025, 1, 1),
      to: epoch(2025, 1, 1) + (now - epoch(2026, 1, 1)),
    })
  })
  it('shifts a leap-day window back one year without rolling into March', () => {
    const window = { from: epoch(2028, 2, 29), to: epoch(2028, 3, 1) }
    expect(
      resolveComparison({
        period: 'custom',
        window,
        mode: 'same-period-last-year',
        timezone: jamaica,
        now: epoch(2028, 6, 1),
      })
    ).toEqual({ from: epoch(2027, 2, 28), to: epoch(2027, 3, 1) })
  })
  it('compares this-quarter with the previous quarter', () => {
    const late = epoch(2026, 9, 30, 20)
    expect(compare('previous-quarter', 'previous-period', late)).toEqual({
      from: epoch(2026, 1, 1),
      to: epoch(2026, 4, 1),
    })
  })
})

describe('pickGranularity', () => {
  const all: Granularity[] = ['hour', 'day', 'week', 'month']
  const days = (count: number) => ({ from: 0, to: count * 86400 })

  it('uses hours for 24 hours', () =>
    expect(pickGranularity(days(1), all)).toBe('hour'))
  it('uses days for 30 days', () =>
    expect(pickGranularity(days(30), all)).toBe('day'))
  it('uses weeks for 90 days', () =>
    expect(pickGranularity(days(90), all)).toBe('week'))
  it('uses weeks for 12 months', () =>
    expect(pickGranularity(days(365), all)).toBe('week'))
  it('uses months for a 5-year range', () =>
    expect(pickGranularity(days(5 * 365), all)).toBe('month'))
  it('skips hours when not allowed', () =>
    expect(pickGranularity(days(1), ['day', 'week'])).toBe('day'))
  it('only offers the allowed ones', () =>
    expect(pickGranularity(days(30), ['month'])).toBe('month'))
  it('falls back to the largest allowed', () =>
    expect(pickGranularity(days(5 * 365), ['day', 'week'])).toBe('week'))
  it('throws when nothing is allowed', () =>
    expect(() => pickGranularity(days(1), [])).toThrow(RangeError))
})

describe('bucketBoundaries', () => {
  it('splits a window into zoned days', () => {
    const window = { from: epoch(2026, 9, 1), to: epoch(2026, 9, 4) }
    expect(bucketBoundaries(window, 'day', jamaica)).toEqual([
      { start: epoch(2026, 9, 1), end: epoch(2026, 9, 2) },
      { start: epoch(2026, 9, 2), end: epoch(2026, 9, 3) },
      { start: epoch(2026, 9, 3), end: epoch(2026, 9, 4) },
    ])
  })
  it('starts weeks on Monday and clips the ends of the window', () => {
    // 2026-09-02 is a Wednesday, 2026-09-16 is a Wednesday.
    const window = { from: epoch(2026, 9, 2), to: epoch(2026, 9, 16) }
    expect(bucketBoundaries(window, 'week', jamaica)).toEqual([
      { start: epoch(2026, 9, 2), end: epoch(2026, 9, 7) },
      { start: epoch(2026, 9, 7), end: epoch(2026, 9, 14) },
      { start: epoch(2026, 9, 14), end: epoch(2026, 9, 16) },
    ])
  })
  it('splits months at the first of the month', () => {
    const window = { from: epoch(2026, 8, 15), to: epoch(2026, 10, 15) }
    expect(bucketBoundaries(window, 'month', jamaica)).toEqual([
      { start: epoch(2026, 8, 15), end: epoch(2026, 9, 1) },
      { start: epoch(2026, 9, 1), end: epoch(2026, 10, 1) },
      { start: epoch(2026, 10, 1), end: epoch(2026, 10, 15) },
    ])
  })
  it('keeps zoned days across a New York DST change', () => {
    const window = {
      from: local(newYork, 2026, 3, 7),
      to: local(newYork, 2026, 3, 10),
    }
    const buckets = bucketBoundaries(window, 'day', newYork)
    expect(buckets).toHaveLength(3)
    expect(buckets[1]!.end - buckets[1]!.start).toBe(86_400 - 3_600)
  })
  it('splits hours', () =>
    expect(
      bucketBoundaries({ from: 3_600, to: 3_600 * 3 }, 'hour', 'UTC')
    ).toEqual([
      { start: 3_600, end: 7_200 },
      { start: 7_200, end: 10_800 },
    ]))
  it('returns no buckets for an empty window', () =>
    expect(bucketBoundaries({ from: 5, to: 5 }, 'day', 'UTC')).toEqual([]))
  it('refuses a series with too many buckets', () =>
    expect(() =>
      bucketBoundaries(
        { from: 0, to: (MAX_SERIES_BUCKETS + 1) * 3_600 },
        'hour',
        'UTC'
      )
    ).toThrow(RangeError))
})
