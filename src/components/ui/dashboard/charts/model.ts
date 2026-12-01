import type { TileSize } from '@/lib/dashboards/layout'
import type { MetricUnit } from '@/lib/metrics/definition'
import type {
  MetricGroup,
  MetricResult,
  MetricResultOk,
} from '@/lib/metrics/result'
import {
  currencyMinorUnitDigits,
  formatMoney,
  formatMinorUnits,
} from '@876/projects/shared/core/lib/money/index'
import type { Granularity } from '@/lib/reports/periods'

/*
 * Pure shaping shared by the Invoice and Console chart styles. Charts receive a
 * MetricResult and nothing else, so everything they need (the group for the
 * page currency, plot numbers, display text, bucket labels) is derived here.
 * Display text never goes through Number#toString: values stay integer strings
 * until they are scaled for plotting.
 */

const NUMBER_LOCALE = 'en-JM'
const DATE_LOCALE = 'en-US'

export type ChartSize = TileSize

export type ChartResultProps = {
  result: MetricResult
  /** Accessible name for the chart, normally the tile title. */
  label: string
  /** Money tiles show one currency at a time; null/undefined takes the first group. */
  currency?: string | null
  /** Shown for a currency with no rows. */
  emptyMessage?: string
  className?: string
}

export function okResult(result: MetricResult): MetricResultOk | null {
  return result.status === 'ok' ? result : null
}

export function selectGroup(
  result: MetricResultOk,
  currency?: string | null
): MetricGroup | null {
  if (result.unit !== 'money' || !currency) return result.groups[0] ?? null
  const wanted = currency.toUpperCase()

  return (
    result.groups.find((group) => group.currency?.toUpperCase() === wanted) ??
    null
  )
}

export function groupCurrency(
  result: MetricResultOk,
  group: MetricGroup
): string | null {
  return result.unit === 'money' ? group.currency : null
}

export function defaultEmptyMessage(currency?: string | null): string {
  return currency
    ? `No ${currency.toUpperCase()} activity in this period.`
    : 'Nothing in this period.'
}

function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function groupDecimal(decimal: string): string {
  const negative = decimal.startsWith('-')
  const [whole = '', fraction] = (negative ? decimal.slice(1) : decimal).split(
    '.'
  )
  const grouped = groupDigits(whole)

  return `${negative ? '-' : ''}${grouped}${fraction === undefined ? '' : `.${fraction}`}`
}

function formatDuration(seconds: bigint): string {
  if (seconds < 60n) return `${seconds}s`
  const minutes = seconds / 60n
  if (minutes < 60n) return `${minutes}m`
  const hours = minutes / 60n
  const rest = minutes % 60n

  return rest === 0n ? `${hours}h` : `${hours}h ${rest}m`
}

/** Exact display text for one integer-string value. */
export function formatMetricValue(
  value: string,
  unit: MetricUnit,
  currency: string | null
): string {
  const amount = BigInt(value)
  switch (unit) {
    case 'money': {
      if (!currency) return groupDecimal(value)
      if (
        amount <= BigInt(Number.MAX_SAFE_INTEGER) &&
        amount >= -BigInt(Number.MAX_SAFE_INTEGER)
      )
        return formatMoney(value, currency)

      // Beyond double precision: keep every digit rather than rounding.
      return `${currency.toUpperCase()} ${groupDecimal(
        formatMinorUnits(amount, currencyMinorUnitDigits(currency))
      )}`
    }
    case 'count':
      return groupDigits(value)
    case 'percent':
      return `${groupDecimal(formatMinorUnits(amount, 2))}%`
    case 'duration':
      return formatDuration(amount)
  }
}

/** Major units / whole counts as a number, for plotting only. */
export function toPlotNumber(
  value: string,
  unit: MetricUnit,
  currency: string | null
): number {
  const amount = BigInt(value)
  if (unit === 'money') {
    const divisor = 10n ** BigInt(currencyMinorUnitDigits(currency ?? 'USD'))
    return Number(amount / divisor) + Number(amount % divisor) / Number(divisor)
  }
  if (unit === 'percent') return Number(amount) / 100

  return Number(amount)
}

/** Short text for axis ticks and the donut centre: "J$1.2M", "1.2K". */
export function formatCompact(
  plotNumber: number,
  unit: MetricUnit,
  currency: string | null
): string {
  if (unit === 'money' && currency) {
    return new Intl.NumberFormat(NUMBER_LOCALE, {
      style: 'currency',
      currency: currency.toUpperCase(),
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(plotNumber)
  }
  const compact = new Intl.NumberFormat(NUMBER_LOCALE, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(plotNumber)

  return unit === 'percent' ? `${compact}%` : compact
}

export type Change = {
  basisPoints: number
  /** "2.6%" - magnitude only, the arrow carries direction. */
  text: string
  direction: 'up' | 'down'
}

export function describeChange(basisPoints: number | null): Change | null {
  if (basisPoints === null) return null
  const magnitude = Math.abs(basisPoints)

  return {
    basisPoints,
    text: `${(magnitude / 100).toFixed(1)}%`,
    direction: basisPoints >= 0 ? 'up' : 'down',
  }
}

const bucketFormats: Record<Granularity, Intl.DateTimeFormatOptions> = {
  hour: { hour: 'numeric' },
  day: { month: 'short', day: 'numeric' },
  week: { month: 'short', day: 'numeric' },
  month: { month: 'short' },
}

export function formatBucketLabel(
  start: number,
  granularity: Granularity,
  timezone: string
): string {
  return new Intl.DateTimeFormat(DATE_LOCALE, {
    ...bucketFormats[granularity],
    timeZone: timezone,
  }).format(new Date(start * 1000))
}

export type TrendPoint = {
  start: number
  label: string
  current: number
  previous: number | null
  previousLabel: string | null
  /** Exact display text, for tooltips and the accessible table. */
  currentText: string
  previousText: string | null
}

export function trendPoints(
  result: MetricResultOk,
  group: MetricGroup
): TrendPoint[] {
  const series = group.series ?? []
  const granularity = result.granularity ?? 'day'
  const timezone = result.window.timezone
  const currency = groupCurrency(result, group)
  // The previous bucket sits the same distance before the current one as the
  // comparison window sits before the window.
  const offset =
    result.window.kind === 'period' &&
    result.comparisonWindow?.kind === 'period'
      ? result.window.from - result.comparisonWindow.from
      : null

  return series.map((bucket) => {
    const hasPrevious = bucket.previous !== null
    return {
      start: bucket.start,
      label: formatBucketLabel(bucket.start, granularity, timezone),
      current: toPlotNumber(bucket.value, result.unit, currency),
      previous: hasPrevious
        ? toPlotNumber(bucket.previous as string, result.unit, currency)
        : null,
      previousLabel:
        hasPrevious && offset !== null
          ? formatBucketLabel(bucket.start - offset, granularity, timezone)
          : null,
      currentText: formatMetricValue(bucket.value, result.unit, currency),
      previousText: hasPrevious
        ? formatMetricValue(bucket.previous as string, result.unit, currency)
        : null,
    }
  })
}

/** At most `max` evenly spread indexes, always including the first and last. */
export function pickTickIndexes(count: number, max = 6): number[] {
  if (count <= max) return Array.from({ length: count }, (_, index) => index)
  const step = (count - 1) / (max - 1)

  return Array.from(
    new Set(Array.from({ length: max }, (_, i) => Math.round(i * step)))
  )
}

/** Share of `part` in `total` as basis points, BigInt math, clamped to 0..10000. */
export function shareBasisPoints(part: string, total: string): number {
  const whole = BigInt(total)
  const piece = BigInt(part)
  if (whole <= 0n || piece <= 0n) return 0
  const share = (piece * 10_000n) / whole

  return Number(share > 10_000n ? 10_000n : share)
}

export function formatShare(basisPoints: number): string {
  return `${Math.round(basisPoints / 100)}%`
}

export type Slice = {
  key: string
  label: string
  value: string
  other: boolean
}

/** The first `max` breakdown rows, with whatever else the total holds as "Other". */
export function donutSlices(group: MetricGroup, max = 4): Slice[] {
  const rows = group.breakdown ?? []
  const shown = rows.slice(0, max).map((row) => ({ ...row, other: false }))
  const shownTotal = shown.reduce((sum, row) => sum + BigInt(row.value), 0n)
  const remainder = BigInt(group.value) - shownTotal

  return remainder > 0n
    ? [
        ...shown,
        {
          key: 'other',
          label: 'Other',
          value: remainder.toString(),
          other: true,
        },
      ]
    : shown
}

/** a - b for two results of the same window, e.g. net cash = received - refunded. */
export function subtractResults(
  minuend: MetricResult,
  subtrahend: MetricResult,
  key: string
): MetricResult {
  if (minuend.status !== 'ok') return { ...minuend, key }
  if (subtrahend.status !== 'ok') return { ...subtrahend, key }
  const groups = minuend.groups.map((group): MetricGroup => {
    const other = subtrahend.groups.find(
      (candidate) => candidate.currency === group.currency
    )
    if (!other) return group
    const minus = (a: string, b: string) => (BigInt(a) - BigInt(b)).toString()

    return {
      currency: group.currency,
      value: minus(group.value, other.value),
      previous:
        group.previous !== null && other.previous !== null
          ? minus(group.previous, other.previous)
          : null,
      series:
        group.series?.map((bucket) => {
          const match = other.series?.find((o) => o.start === bucket.start)
          return {
            ...bucket,
            value: match ? minus(bucket.value, match.value) : bucket.value,
            previous:
              bucket.previous !== null && match?.previous != null
                ? minus(bucket.previous, match.previous)
                : null,
          }
        }) ?? null,
      breakdown: null,
    }
  })

  return { ...minuend, key, groups }
}
