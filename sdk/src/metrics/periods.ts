import { z } from 'zod'

export const relativePeriodKeySchema = z.enum([
  'today',
  'yesterday',
  'this-week',
  'previous-week',
  'this-month',
  'previous-month',
  'this-quarter',
  'previous-quarter',
  'this-year',
  'previous-year',
  'year-to-date',
  'last-24-hours',
  'last-7-days',
  'last-30-days',
  'last-90-days',
  'last-12-months',
  'custom',
])

export type RelativePeriodKey = z.infer<typeof relativePeriodKeySchema>
export type ReportPeriod = { from: number; to: number }

export const comparisonModeSchema = z.enum([
  'previous-period',
  'same-period-last-year',
])
export type ComparisonMode = z.infer<typeof comparisonModeSchema>

export const granularitySchema = z.enum(['hour', 'day', 'week', 'month'])
export type Granularity = z.infer<typeof granularitySchema>

type ZonedDate = { year: number; month: number; day: number }

function zonedDate(timezone: string, unixSeconds: number): ZonedDate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(unixSeconds * 1000))
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? Number.NaN)

  return { year: get('year'), month: get('month'), day: get('day') }
}

function zoneOffsetMs(timezone: string, utcMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs))
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? Number.NaN)
  const localAsUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour') % 24,
    get('minute'),
    get('second')
  )

  return localAsUtc - utcMs
}

export function zonedMidnightToUnixSeconds(
  date: ZonedDate,
  timezone: string
): number {
  const base = Date.UTC(date.year, date.month - 1, date.day)
  let guess = base - zoneOffsetMs(timezone, base)
  guess = base - zoneOffsetMs(timezone, guess)

  return Math.floor(guess / 1000)
}

function addDays(date: ZonedDate, days: number): ZonedDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days))

  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  }
}

function shiftMonths(date: ZonedDate, delta: number): ZonedDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1 + delta, 1))

  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: 1,
  }
}

function monday(date: ZonedDate): ZonedDate {
  const weekday = new Date(
    Date.UTC(date.year, date.month - 1, date.day)
  ).getUTCDay()
  return addDays(date, -(weekday === 0 ? 6 : weekday - 1))
}

export function resolvePeriod(
  key: RelativePeriodKey,
  options: {
    timezone: string
    now: number
    from?: number
    to?: number
  }
): ReportPeriod {
  if (key === 'custom') {
    if (
      !Number.isInteger(options.from) ||
      !Number.isInteger(options.to) ||
      options.from! >= options.to!
    )
      throw new RangeError('Custom periods require a valid from and to range.')
    return { from: options.from!, to: options.to! }
  }

  if (key === 'last-24-hours')
    return { from: options.now - 86_400, to: options.now }

  const today = zonedDate(options.timezone, options.now)
  const tomorrow = addDays(today, 1)
  let start: ZonedDate
  let end: ZonedDate

  switch (key) {
    case 'today':
      start = today
      end = tomorrow
      break
    case 'yesterday':
      start = addDays(today, -1)
      end = today
      break
    case 'this-week':
      start = monday(today)
      end = addDays(start, 7)
      break
    case 'previous-week':
      end = monday(today)
      start = addDays(end, -7)
      break
    case 'this-month':
      start = { ...today, day: 1 }
      end = shiftMonths(start, 1)
      break
    case 'previous-month':
      end = { ...today, day: 1 }
      start = shiftMonths(end, -1)
      break
    case 'this-quarter': {
      const month = Math.floor((today.month - 1) / 3) * 3 + 1
      start = { year: today.year, month, day: 1 }
      end = shiftMonths(start, 3)
      break
    }
    case 'previous-quarter': {
      const month = Math.floor((today.month - 1) / 3) * 3 + 1
      end = { year: today.year, month, day: 1 }
      start = shiftMonths(end, -3)
      break
    }
    case 'this-year':
      start = { year: today.year, month: 1, day: 1 }
      end = { year: today.year + 1, month: 1, day: 1 }
      break
    case 'previous-year':
      start = { year: today.year - 1, month: 1, day: 1 }
      end = { year: today.year, month: 1, day: 1 }
      break
    case 'year-to-date':
      start = { year: today.year, month: 1, day: 1 }
      end = tomorrow
      break
    case 'last-7-days':
      start = addDays(today, -6)
      end = tomorrow
      break
    case 'last-30-days':
      start = addDays(today, -29)
      end = tomorrow
      break
    case 'last-90-days':
      start = addDays(today, -89)
      end = tomorrow
      break
    case 'last-12-months':
      start = shiftMonths({ ...today, day: 1 }, -11)
      end = shiftMonths(start, 12)
      break
  }

  return {
    from: zonedMidnightToUnixSeconds(start, options.timezone),
    to: zonedMidnightToUnixSeconds(end, options.timezone),
  }
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function dayNumber(date: ZonedDate): number {
  return Math.round(
    Date.UTC(date.year, date.month - 1, date.day) / (86_400 * 1000)
  )
}

// Shifts an instant back one zoned calendar year, keeping its local time of day.
// Feb 29 clamps to Feb 28 so a leap-day window never rolls into March.
function shiftYearBack(unixSeconds: number, timezone: string): number {
  const date = zonedDate(timezone, unixSeconds)
  const timeOfDay = unixSeconds - zonedMidnightToUnixSeconds(date, timezone)
  const year = date.year - 1
  const day = Math.min(date.day, daysInMonth(year, date.month))

  return (
    zonedMidnightToUnixSeconds({ year, month: date.month, day }, timezone) +
    timeOfDay
  )
}

function isZonedMidnight(unixSeconds: number, timezone: string): boolean {
  return (
    zonedMidnightToUnixSeconds(zonedDate(timezone, unixSeconds), timezone) ===
    unixSeconds
  )
}

function previousCalendarUnit(
  period: RelativePeriodKey,
  window: ReportPeriod,
  timezone: string
): ReportPeriod | null {
  const months =
    period === 'this-month' || period === 'previous-month'
      ? 1
      : period === 'this-quarter' || period === 'previous-quarter'
        ? 3
        : period === 'this-year' || period === 'previous-year'
          ? 12
          : null
  if (months === null) return null

  return {
    from: zonedMidnightToUnixSeconds(
      shiftMonths(zonedDate(timezone, window.from), -months),
      timezone
    ),
    to: window.from,
  }
}

/** The comparison window for a resolved period. */
export function resolveComparison(input: {
  period: RelativePeriodKey
  window: ReportPeriod
  mode: ComparisonMode
  timezone: string
  now: number
}): ReportPeriod {
  const { period, window, mode, timezone, now } = input
  let comparison: ReportPeriod

  if (mode === 'same-period-last-year' || period === 'year-to-date') {
    comparison = {
      from: shiftYearBack(window.from, timezone),
      to: shiftYearBack(window.to, timezone),
    }
  } else {
    const calendar = previousCalendarUnit(period, window, timezone)
    if (calendar) comparison = calendar
    else if (
      period !== 'last-24-hours' &&
      isZonedMidnight(window.from, timezone) &&
      isZonedMidnight(window.to, timezone)
    ) {
      const fromDate = zonedDate(timezone, window.from)
      const days =
        dayNumber(zonedDate(timezone, window.to)) - dayNumber(fromDate)
      comparison = {
        from: zonedMidnightToUnixSeconds(addDays(fromDate, -days), timezone),
        to: window.from,
      }
    } else {
      comparison = {
        from: window.from - (window.to - window.from),
        to: window.from,
      }
    }
  }

  // Compare only the elapsed span of a running window. Elapsed seconds are not
  // re-zoned, so across a DST change this can be off by one hour; Jamaica has
  // no DST, and the drift is accepted.
  if (window.to > now)
    return {
      from: comparison.from,
      to: Math.min(comparison.to, comparison.from + (now - window.from)),
    }

  return comparison
}

const GRANULARITY_ORDER: readonly Granularity[] = [
  'hour',
  'day',
  'week',
  'month',
]
const GRANULARITY_SECONDS: Record<Granularity, number> = {
  hour: 3_600,
  day: 86_400,
  week: 604_800,
  month: 2_629_800,
}

/** Smallest allowed granularity that keeps the bucket count at or under 62. */
export function pickGranularity(
  window: ReportPeriod,
  allowed: readonly Granularity[]
): Granularity {
  const candidates = GRANULARITY_ORDER.filter((value) =>
    allowed.includes(value)
  )
  if (candidates.length === 0)
    throw new RangeError('At least one granularity must be allowed.')
  const span = window.to - window.from

  for (const candidate of candidates) {
    const buckets = Math.ceil(span / GRANULARITY_SECONDS[candidate])
    if (buckets <= (candidate === 'hour' ? 48 : 62)) return candidate
  }

  return candidates[candidates.length - 1]!
}

export type PeriodBucket = { start: number; end: number }

/** The most buckets one series may have. */
export const MAX_SERIES_BUCKETS = 366

function nextBucketStart(
  cursor: number,
  granularity: Granularity,
  timezone: string
): number {
  if (granularity === 'hour') return cursor - (cursor % 3_600) + 3_600
  const date = zonedDate(timezone, cursor)
  const next =
    granularity === 'day'
      ? addDays(date, 1)
      : granularity === 'week'
        ? addDays(monday(date), 7)
        : shiftMonths(date, 1)

  return zonedMidnightToUnixSeconds(next, timezone)
}

/**
 * Splits a window into consecutive buckets that start on zoned day, Monday-week or
 * month boundaries. The first bucket starts at `window.from` and the last ends at
 * `window.to`, so a window that does not start on a boundary has partial end buckets.
 * Throws a RangeError when the window needs more than `MAX_SERIES_BUCKETS` buckets.
 */
export function bucketBoundaries(
  window: ReportPeriod,
  granularity: Granularity,
  timezone: string
): PeriodBucket[] {
  const buckets: PeriodBucket[] = []
  let start = window.from

  while (start < window.to) {
    if (buckets.length >= MAX_SERIES_BUCKETS)
      throw new RangeError(
        `A series is limited to ${MAX_SERIES_BUCKETS} buckets; use a larger granularity or a shorter window.`
      )
    const end = Math.min(
      nextBucketStart(start, granularity, timezone),
      window.to
    )
    buckets.push({ start, end })
    start = end
  }

  return buckets
}
