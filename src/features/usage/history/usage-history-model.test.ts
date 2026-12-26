import { describe, expect, it } from 'vitest'
import type { UsageFigures, UsageSummaryGroup } from '@876/projects/contracts'

import { usageFigures } from '../usage-figures-fixtures'
import {
  historyColumns,
  historyFigures,
  historyRows,
  historySeries,
  holdsMeasure,
  type HistoryUsage,
} from './usage-history-model'
import {
  historyHref,
  historyView,
  type HistoryParams,
} from './usage-history-query'

const NOW = new Date('2027-01-06T10:00:00Z')
const view = (params: HistoryParams = {}) => historyView(params, NOW)

const group = (
  key: string,
  figures: Partial<UsageFigures>,
  split?: UsageSummaryGroup['split']
): UsageSummaryGroup => ({
  key,
  label: key,
  ...usageFigures(figures),
  ...(split ? { split } : {}),
})
const part = (key: string, figures: Partial<UsageFigures>) => ({
  key,
  label: key,
  figures: usageFigures(figures),
})
const usageOf = (
  groups: UsageSummaryGroup[],
  splitGroups: UsageSummaryGroup[],
  total: Partial<UsageFigures> = {}
): HistoryUsage => ({ total: usageFigures(total), groups, splitGroups })

describe('historyView', () => {
  it('compares with the range of the same length right before it', () => {
    expect(view({ range: '7d' })).toMatchObject({
      since: '2026-12-31',
      until: '2027-01-06',
      previous: { since: '2026-12-24', until: '2026-12-30' },
    })
    expect(view({ range: 'month' })).toMatchObject({
      since: '2027-01-01',
      previous: { since: '2026-12-26', until: '2026-12-31' },
    })
  })

  it('leaves out days to come, and days beyond what the API answers', () => {
    expect(view({ since: '2025-01-01', until: '2027-01-31' })).toMatchObject({
      range: 'custom',
      since: '2026-01-06',
      until: '2027-01-06',
      days: 366,
    })
  })

  it('opens the default view for a URL that makes no sense', () => {
    const odd = view({
      since: '2026-02-31',
      until: '2026-03-02',
      measure: 'hours',
      by: 'user',
    })
    expect(odd).toEqual(view())
    expect(historyHref(odd)).toBe('/fleet/usage/history')
  })
})

describe('historyColumns', () => {
  it('has a column for each week from 91 days on, also across the year', () => {
    const long = view({ since: '2026-10-08', until: '2027-01-06' })
    expect(long.days).toBe(91)
    const usage = usageOf(
      [
        group('2026-12-31', {}, [part('a', { inputTokens: 5 })]),
        group('2027-01-01', {}, [part('a', { inputTokens: 7 })]),
        group('2027-01-04', {}, [part('a', { inputTokens: 11 })]),
      ],
      [group('a', { inputTokens: 23 })]
    )
    const columns = historyColumns(
      usage,
      long,
      [{ key: 'a', label: 'a' }],
      'tokens',
      null
    )
    // The first and last week are cut by the range.
    expect(columns).toHaveLength(14)
    expect(columns[0]!.label).toBe('Oct 8 – Oct 11')
    expect(columns.slice(-2)).toMatchObject([
      { label: 'Dec 28 – Jan 3', parts: [{ key: 'a', value: 12 }] },
      { label: 'Jan 4 – Jan 6', parts: [{ key: 'a', value: 11 }] },
    ])
    expect(
      historyColumns(
        usage,
        view({ since: '2026-10-09', until: '2027-01-06' }),
        [],
        'tokens',
        null
      )
    ).toHaveLength(90)
  })

  it('adds amounts exactly, and tells an unknown value from a day without use', () => {
    const short = view({ since: '2027-01-04', until: '2027-01-06' })
    const usage = usageOf(
      [
        group('2027-01-04', { apiValue: '0.3' }, [
          part('a', { apiValue: '0.1' }),
          part('other', { apiValue: '0.2' }),
        ]),
        group('2027-01-05', { apiValue: null }, [part('a', {})]),
      ],
      [group('a', { apiValue: '0.1' })]
    )
    const series = historySeries(usage, short, 'api-value', 'USD')
    expect(series.map(({ label }) => label)).toEqual(['a', 'Other'])
    expect(
      historyColumns(usage, short, series, 'api-value', 'USD').map(
        ({ used, total }) => [used, total]
      )
    ).toEqual([
      [true, '0.3'],
      [true, null],
      [false, null],
    ])
  })
})

describe('the largest groups', () => {
  const day = view({ since: '2027-01-06', until: '2027-01-06' })
  const keys = ['a', 'b', 'c', 'd', 'e', 'f']
  const usage = usageOf(
    [
      group(
        '2027-01-06',
        {},
        ['a', 'b', 'c', 'd', 'e', 'other'].map((key) => part(key, {}))
      ),
    ],
    keys.map((key, index) =>
      group(key, {
        apiValue: String(10 - index),
        // `f` is the smallest by value and the largest by tokens.
        inputTokens: key === 'f' ? 900 : 100 + index,
      })
    )
  )

  it('needs another answer only for groups that this one put under Other', () => {
    expect(holdsMeasure(usage, 'api-value', 'USD')).toBe(true)
    expect(holdsMeasure(usage, 'tokens', null)).toBe(false)
  })

  it('lists every group by the measure', () => {
    const rows = historyRows(usage, day, 'tokens', null)
    expect(rows.map(({ key }) => key)).toEqual(['f', 'e', 'd', 'c', 'b', 'a'])
    expect(rows[0]!.href).toBe(
      `/reports/ai-delivery?from=${Date.UTC(2027, 0, 6) / 1000}&to=${Date.UTC(2027, 0, 7) / 1000}&projectId=f`
    )
  })
})

describe('historyFigures', () => {
  it('has an amount for each currency, compared with the same currency', () => {
    const total = usageFigures({
      inputTokens: 150,
      apiValue: null,
      currencies: [
        { currency: 'EUR', apiValue: '2', cash: null },
        { currency: 'USD', apiValue: '3', cash: '1' },
      ],
      cacheHitRate: 0.5,
    })
    const figures = historyFigures(
      total,
      usageFigures({ inputTokens: 100, apiValue: '2', cacheHitRate: 0.625 })
    )
    expect(
      figures.map(({ key, value, change }) => [key, value, change?.text])
    ).toEqual([
      ['tokens', 150, '50.0%'],
      ['api-value-EUR', '2', undefined],
      ['api-value-USD', '3', '50.0%'],
      ['paid-USD', '1', undefined],
      ['cache-hit-rate', 0.5, '12.5 pts'],
    ])
  })

  it('has no change without usage before, and no payment that is restricted', () => {
    const figures = historyFigures(
      usageFigures({ inputTokens: 10, apiValue: '1', restricted: true }),
      usageFigures({ requests: 0, executions: 0 })
    )
    expect(figures.map(({ key }) => key)).toEqual([
      'tokens',
      'api-value-USD',
      'cache-hit-rate',
    ])
    expect(figures.every(({ change }) => change === null)).toBe(true)
  })
})
