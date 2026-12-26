import {
  metricChangeBasisPoints,
  metricChangeTone,
  type Granularity,
  type MetricDirection,
  type MetricResult,
  type MetricResultOk,
  type MetricUnit,
} from '@876/projects/metrics'
import { describeChange } from '@/components/ui/dashboard/charts/model'
import type { ReportPeriod } from '@/types/reporting'

const USAGE_SUMMARY_MAX_DAYS = 365

export type KpiDelta = {
  direction: 'up' | 'down'
  text: string
  tone: 'good' | 'bad' | 'neutral'
}

export type RankedEntry = {
  key: string
  label: string
  value: number
}

export type TrendBucketInput = {
  start: number
  end: number
  value: number
  previous?: number | null
}

function toIntString(value: number | bigint): string {
  if (typeof value === 'bigint') return value.toString()
  if (!Number.isFinite(value)) return '0'
  return String(Math.round(value))
}

function makeBaseResult(
  key: string,
  unit: MetricUnit,
  period?: ReportPeriod,
  granularity: Granularity | null = null,
  comparisonPeriod: ReportPeriod | null = null
): Omit<MetricResultOk, 'groups'> {
  const now = period?.to ?? Math.floor(Date.now() / 1000)
  return {
    object: 'metric-result',
    status: 'ok',
    key,
    unit,
    temporal: period ? 'flow' : 'snapshot',
    window: period
      ? {
          kind: 'period',
          period: 'custom',
          from: Math.max(0, Math.floor(period.from)),
          to: Math.max(0, Math.floor(period.to)),
          timezone: 'UTC',
        }
      : {
          kind: 'as-of',
          asOf: Math.max(0, Math.floor(now)),
          timezone: 'UTC',
        },
    comparisonWindow: comparisonPeriod
      ? {
          kind: 'period',
          period: 'custom',
          from: Math.max(0, Math.floor(comparisonPeriod.from)),
          to: Math.max(0, Math.floor(comparisonPeriod.to)),
          timezone: 'UTC',
        }
      : null,
    granularity,
    computedAt: Math.max(0, Math.floor(now)),
    dataAsOf: Math.max(0, Math.floor(now)),
  }
}

/** Previous equal-length period immediately preceding `period`, or null when invalid. */
export function previousPeriodOf(period: ReportPeriod): ReportPeriod | null {
  const span = period.to - period.from
  if (!Number.isFinite(span) || span <= 0) return null
  const from = period.from - span
  if (from < 0) return null
  return { from, to: period.from }
}

/** Compute a Console DeltaPill payload from real current + previous figures only. */
export function computeDelta(
  current: number | bigint | null,
  previous: number | bigint | null | undefined,
  direction: MetricDirection
): KpiDelta | null {
  if (current === null || previous === null || previous === undefined)
    return null
  const basisPoints = metricChangeBasisPoints(
    toIntString(current),
    toIntString(previous)
  )
  const change = describeChange(basisPoints)
  if (!change) return null
  return {
    direction: change.direction,
    text: change.text,
    tone: metricChangeTone(direction, change.basisPoints),
  }
}

/** Ranked list metric for integer counts (sorted descending, zero rows dropped). */
export function buildCountRankedMetric(
  key: string,
  rows: readonly RankedEntry[],
  options: {
    period?: ReportPeriod
    denominator?: number
    preserveOrder?: boolean
  } = {}
): MetricResultOk {
  const filtered = rows.filter(
    (row) => Number.isFinite(row.value) && row.value > 0
  )
  const ordered = options.preserveOrder
    ? filtered
    : [...filtered].sort(
        (a, b) => b.value - a.value || a.label.localeCompare(b.label)
      )
  const total =
    options.denominator ??
    ordered.reduce((sum, row) => sum + Math.round(row.value), 0)

  return {
    ...makeBaseResult(key, 'count', options.period),
    groups: [
      {
        currency: null,
        value: toIntString(total),
        previous: null,
        series: null,
        breakdown: ordered.map((row) => ({
          key: row.key,
          label: row.label,
          value: toIntString(row.value),
        })),
      },
    ],
  }
}

/** Ranked list metric for durations given in minutes (Console `duration` unit is seconds). */
export function buildDurationRankedMetric(
  key: string,
  rows: readonly RankedEntry[],
  options: { period?: ReportPeriod; denominatorMinutes?: number } = {}
): MetricResultOk {
  const filtered = rows.filter(
    (row) => Number.isFinite(row.value) && row.value > 0
  )
  const ordered = [...filtered].sort(
    (a, b) => b.value - a.value || a.label.localeCompare(b.label)
  )
  const totalMinutes =
    options.denominatorMinutes ??
    ordered.reduce((sum, row) => sum + Math.round(row.value), 0)

  return {
    ...makeBaseResult(key, 'duration', options.period),
    groups: [
      {
        currency: null,
        value: toIntString(totalMinutes * 60),
        previous: null,
        series: null,
        breakdown: ordered.map((row) => ({
          key: row.key,
          label: row.label,
          value: toIntString(Math.round(row.value) * 60),
        })),
      },
    ],
  }
}

/** Ranked list metric for percentages given as 0..N numbers (Console `percent` unit is basis points). */
export function buildPercentRankedMetric(
  key: string,
  rows: readonly RankedEntry[],
  options: { period?: ReportPeriod; denominatorPercent?: number } = {}
): MetricResultOk {
  const filtered = rows.filter(
    (row) => Number.isFinite(row.value) && row.value >= 0
  )
  const ordered = [...filtered].sort(
    (a, b) => b.value - a.value || a.label.localeCompare(b.label)
  )
  const maxPercent = ordered.reduce((top, row) => Math.max(top, row.value), 0)
  const denominator = Math.max(100, options.denominatorPercent ?? maxPercent)

  return {
    ...makeBaseResult(key, 'percent', options.period),
    groups: [
      {
        currency: null,
        value: toIntString(denominator * 100),
        previous: null,
        series: null,
        breakdown: ordered.map((row) => ({
          key: row.key,
          label: row.label,
          value: toIntString(row.value * 100),
        })),
      },
    ],
  }
}

/** Ranked list metric for money given in minor units (`bigint`). */
export function buildMoneyRankedMetric(
  key: string,
  currency: string,
  rows: ReadonlyArray<{ key: string; label: string; minor: bigint }>,
  options: { period?: ReportPeriod; denominatorMinor?: bigint } = {}
): MetricResultOk {
  const filtered = rows.filter((row) => row.minor > 0n)
  const ordered = [...filtered].sort((a, b) =>
    a.minor === b.minor
      ? a.label.localeCompare(b.label)
      : b.minor > a.minor
        ? 1
        : -1
  )
  const total =
    options.denominatorMinor ??
    ordered.reduce((sum, row) => sum + row.minor, 0n)

  return {
    ...makeBaseResult(key, 'money', options.period),
    groups: [
      {
        currency: currency.toUpperCase(),
        value: total.toString(),
        previous: null,
        series: null,
        breakdown: ordered.map((row) => ({
          key: row.key,
          label: row.label,
          value: row.minor.toString(),
        })),
      },
    ],
  }
}

/** Time-series `MetricResult` for Console's `Trend` chart. */
export function buildTrendMetric({
  key,
  unit,
  granularity,
  period,
  comparisonPeriod = null,
  currency = null,
  buckets,
}: {
  key: string
  unit: MetricUnit
  granularity: Granularity
  period?: ReportPeriod
  comparisonPeriod?: ReportPeriod | null
  currency?: string | null
  buckets: readonly TrendBucketInput[]
}): MetricResultOk {
  const sorted = [...buckets].sort((a, b) => a.start - b.start)
  const total = sorted.reduce(
    (sum, bucket) => sum + Math.round(bucket.value),
    0
  )
  const hasAnyPrevious = sorted.some(
    (bucket) => bucket.previous !== null && bucket.previous !== undefined
  )
  const previousTotal = hasAnyPrevious
    ? sorted.reduce((sum, bucket) => sum + Math.round(bucket.previous ?? 0), 0)
    : null

  return {
    ...makeBaseResult(key, unit, period, granularity, comparisonPeriod),
    groups: [
      {
        currency: unit === 'money' ? (currency?.toUpperCase() ?? 'USD') : null,
        value: toIntString(total),
        previous: previousTotal === null ? null : toIntString(previousTotal),
        series: sorted.map((bucket) => ({
          start: Math.max(0, Math.floor(bucket.start)),
          end: Math.max(0, Math.floor(bucket.end)),
          value: toIntString(bucket.value),
          previous:
            bucket.previous === null || bucket.previous === undefined
              ? null
              : toIntString(bucket.previous),
        })),
        breakdown: null,
      },
    ],
  }
}

export function unavailableMetric(
  key: string,
  code = 'unavailable',
  message = 'This could not be loaded.'
): MetricResult {
  return {
    object: 'metric-result',
    status: 'unavailable',
    key,
    error: { code, message },
  }
}

/** Parse a `YYYY-MM-DD` UTC calendar date to unix seconds, or null if invalid. */
export function parseCalendarDateSeconds(date: string): number | null {
  const ms = Date.parse(`${date}T00:00:00.000Z`)
  if (!Number.isFinite(ms) || ms < 0) return null
  return Math.floor(ms / 1000)
}

function toIsoDate(unixSeconds: number): string {
  return new Date(Math.max(0, unixSeconds) * 1000).toISOString().slice(0, 10)
}

/** Convert a `[from, to)` report period to inclusive `YYYY-MM-DD` dates clamped within the API's 366-day limit. */
export function toUsageSummaryRange(period: ReportPeriod): {
  since: string
  until: string
} {
  const endSeconds = Math.max(period.from, period.to - 1)
  const maxSpanSeconds = (USAGE_SUMMARY_MAX_DAYS - 1) * 86_400
  const clampedStart = Math.max(period.from, endSeconds - maxSpanSeconds)
  return {
    since: toIsoDate(clampedStart),
    until: toIsoDate(endSeconds),
  }
}

/** Compact human-readable token count (`1.2M`, `42.5K`, `850`). */
export function formatCompactTokens(tokens: number | null): string {
  if (tokens === null) return '—'
  if (!Number.isFinite(tokens) || tokens < 0) return '0'
  if (tokens < 1_000) return String(Math.round(tokens))
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(tokens)
}

/** Format an estimated currency amount from major units (`estimatedCost`). */
export function formatEstimatedCost(
  amount: number | null,
  currency: string | null
): string {
  if (amount === null || !Number.isFinite(amount)) return '—'
  const code = (currency ?? 'USD').toUpperCase()
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: amount > 0 && amount < 0.01 ? 4 : 2,
      maximumFractionDigits: amount > 0 && amount < 0.01 ? 4 : 2,
    }).format(amount)
  } catch {
    return `${code} ${amount.toFixed(2)}`
  }
}

/** Bucket unix-second timestamps into daily (<= 45 days) or weekly (> 45 days) count buckets. */
export function bucketTimestampsByPeriod(
  timestamps: readonly number[],
  period?: ReportPeriod
): { granularity: 'day' | 'week'; buckets: TrendBucketInput[] } {
  const valid = timestamps.filter((ts) => Number.isFinite(ts) && ts > 0)
  if (valid.length === 0) return { granularity: 'day', buckets: [] }

  const minTs = period?.from ?? Math.min(...valid)
  const maxTs = period
    ? Math.max(period.from, period.to - 1)
    : Math.max(...valid)
  const spanDays = Math.max(1, Math.ceil((maxTs - minTs + 1) / 86_400))
  const granularity: 'day' | 'week' = spanDays > 45 ? 'week' : 'day'
  const step = granularity === 'week' ? 7 * 86_400 : 86_400

  const startFloor = Math.floor(minTs / 86_400) * 86_400
  const counts = new Map<number, number>()
  for (const ts of valid) {
    if (period && (ts < period.from || ts >= period.to)) continue
    const offset = Math.max(0, Math.floor((ts - startFloor) / step))
    const bucketStart = startFloor + offset * step
    counts.set(bucketStart, (counts.get(bucketStart) ?? 0) + 1)
  }
  if (counts.size === 0) return { granularity, buckets: [] }

  const bucketStarts = [...counts.keys()].sort((a, b) => a - b)
  const first = bucketStarts[0]!
  const last = bucketStarts[bucketStarts.length - 1]!
  const buckets: TrendBucketInput[] = []
  for (let start = first; start <= last; start += step) {
    buckets.push({
      start,
      end: start + step,
      value: counts.get(start) ?? 0,
      previous: null,
    })
  }
  return { granularity, buckets }
}
