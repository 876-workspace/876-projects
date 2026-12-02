import { describe, expect, it } from 'vitest'

import {
  bucketTimestampsByPeriod,
  buildCountRankedMetric,
  buildDurationRankedMetric,
  buildMoneyRankedMetric,
  buildPercentRankedMetric,
  buildTrendMetric,
  computeDelta,
  formatCompactTokens,
  formatEstimatedCost,
  parseCalendarDateSeconds,
  previousPeriodOf,
  toUsageSummaryRange,
} from './dashboard-metrics'

describe('dashboard-metrics', () => {
  it('computes the equal-length previous period and guards invalid spans', () => {
    expect(previousPeriodOf({ from: 2_000, to: 3_000 })).toEqual({
      from: 1_000,
      to: 2_000,
    })
    expect(previousPeriodOf({ from: 500, to: 1_500 })).toBeNull()
    expect(previousPeriodOf({ from: 2_000, to: 2_000 })).toBeNull()
  })

  it('computes deltas only when real previous values exist and applies direction tone', () => {
    expect(computeDelta(120, null, 'up-is-good')).toBeNull()
    expect(computeDelta(120, 0, 'up-is-good')).toBeNull()
    expect(computeDelta(120, 100, 'up-is-good')).toEqual({
      direction: 'up',
      text: '20.0%',
      tone: 'good',
    })
    expect(computeDelta(120, 100, 'down-is-good')).toEqual({
      direction: 'up',
      text: '20.0%',
      tone: 'bad',
    })
    expect(computeDelta(80, 100, 'down-is-good')).toEqual({
      direction: 'down',
      text: '20.0%',
      tone: 'good',
    })
  })

  it('builds count, duration, percent, and money ranked MetricResults sorted descending', () => {
    const counts = buildCountRankedMetric('counts', [
      { key: 'a', label: 'Alpha', value: 2 },
      { key: 'b', label: 'Beta', value: 5 },
      { key: 'c', label: 'Zero', value: 0 },
    ])
    expect(counts.groups[0]?.value).toBe('7')
    expect(counts.groups[0]?.breakdown).toEqual([
      { key: 'b', label: 'Beta', value: '5' },
      { key: 'a', label: 'Alpha', value: '2' },
    ])

    const durations = buildDurationRankedMetric('durations', [
      { key: 'u1', label: 'Ada', value: 90 },
    ])
    expect(durations.unit).toBe('duration')
    expect(durations.groups[0]?.value).toBe('5400')
    expect(durations.groups[0]?.breakdown?.[0]?.value).toBe('5400')

    const percents = buildPercentRankedMetric('pct', [
      { key: 'm1', label: 'box-1', value: 64 },
    ])
    expect(percents.unit).toBe('percent')
    expect(percents.groups[0]?.value).toBe('10000')
    expect(percents.groups[0]?.breakdown?.[0]?.value).toBe('6400')

    const money = buildMoneyRankedMetric('cost', 'usd', [
      { key: 'p1', label: 'Core', minor: 25000n },
      { key: 'p2', label: 'Web', minor: 50000n },
    ])
    expect(money.groups[0]?.currency).toBe('USD')
    expect(money.groups[0]?.value).toBe('75000')
    expect(money.groups[0]?.breakdown?.[0]?.key).toBe('p2')
  })

  it('builds sorted Trend MetricResults with optional previous-period values', () => {
    const trend = buildTrendMetric({
      key: 'daily',
      unit: 'count',
      granularity: 'day',
      buckets: [
        { start: 1_700_086_400, end: 1_700_172_800, value: 8, previous: 6 },
        { start: 1_700_000_000, end: 1_700_086_400, value: 4, previous: 5 },
      ],
    })
    expect(trend.groups[0]?.value).toBe('12')
    expect(trend.groups[0]?.previous).toBe('11')
    expect(trend.groups[0]?.series?.map((b) => b.value)).toEqual(['4', '8'])
  })

  it('clamps usage summary ranges within the API 365-day window', () => {
    const range = toUsageSummaryRange({
      from: Date.UTC(2024, 0, 1) / 1000,
      to: Date.UTC(2026, 0, 1) / 1000,
    })
    expect(range.until).toBe('2025-12-31')
    expect(range.since).toBe('2025-01-01')
  })

  it('buckets timestamps by day for short spans and by week for long spans', () => {
    const day1 = Date.UTC(2026, 10, 1, 10, 0) / 1000
    const day2 = Date.UTC(2026, 10, 3, 12, 0) / 1000
    const daily = bucketTimestampsByPeriod([day1, day1 + 60, day2], {
      from: Date.UTC(2026, 10, 1) / 1000,
      to: Date.UTC(2026, 10, 10) / 1000,
    })
    expect(daily.granularity).toBe('day')
    expect(daily.buckets.map((b) => b.value)).toEqual([2, 0, 1])

    const weekly = bucketTimestampsByPeriod([day1, day2], {
      from: Date.UTC(2026, 8, 1) / 1000,
      to: Date.UTC(2026, 11, 1) / 1000,
    })
    expect(weekly.granularity).toBe('week')
  })

  it('formats tokens, estimated costs, and calendar dates safely', () => {
    expect(formatCompactTokens(850)).toBe('850')
    expect(formatCompactTokens(12_500)).toBe('12.5K')
    expect(formatEstimatedCost(12.5, 'USD')).toBe('$12.50')
    expect(formatEstimatedCost(null, 'USD')).toBe('—')
    expect(parseCalendarDateSeconds('2026-11-14')).toBe(
      Date.UTC(2026, 10, 14) / 1000
    )
    expect(parseCalendarDateSeconds('invalid')).toBeNull()
  })
})
