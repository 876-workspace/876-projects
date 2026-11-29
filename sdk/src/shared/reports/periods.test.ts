import { describe, expect, it } from 'vitest'

import { resolvePeriod } from './periods.js'

const jamaica = 'America/Jamaica'
const now = Date.UTC(2026, 8, 11, 17) / 1000
const options = { timezone: jamaica, fiscalYearStartMonth: 4, now }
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
  it('resolves fiscal year starting in April', () =>
    expect(resolvePeriod('this-fiscal-year', options)).toEqual({
      from: epoch(2026, 4, 1),
      to: epoch(2027, 4, 1),
    }))
  it('resolves previous fiscal year', () =>
    expect(resolvePeriod('previous-fiscal-year', options)).toEqual({
      from: epoch(2025, 4, 1),
      to: epoch(2026, 4, 1),
    }))
  it('uses the prior fiscal start before April', () =>
    expect(
      resolvePeriod('this-fiscal-year', {
        ...options,
        now: Date.UTC(2026, 1, 2, 17) / 1000,
      })
    ).toEqual({ from: epoch(2025, 4, 1), to: epoch(2026, 4, 1) }))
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
  it('rejects fiscal month zero', () =>
    expect(() =>
      resolvePeriod('today', { ...options, fiscalYearStartMonth: 0 })
    ).toThrow(RangeError))
  it('rejects fiscal month thirteen', () =>
    expect(() =>
      resolvePeriod('today', { ...options, fiscalYearStartMonth: 13 })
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
