const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const ISO_DATETIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/
const LAST_N_DAYS_PATTERN = /^last-n-days:([1-9]\d{0,3})$/

/** Largest accepted "last-n-days:<n>" day count. */
export const MAX_RELATIVE_DAYS = 3650

/** Fixed dynamic date keywords accepted in filter values. */
export const DYNAMIC_DATE_KEYWORDS = [
  'today',
  'yesterday',
  'this-week',
  'last-week',
  'this-month',
  'last-month',
  'this-quarter',
  'last-quarter',
  'this-year',
  'last-year',
] as const

/** Ordered choices for the filter panel. A custom range has no dynamic value. */
export const DATE_PRESETS = [
  { label: 'Today', value: 'today' },
  { label: 'Yesterday', value: 'yesterday' },
  { label: 'Last 7 days', value: 'last-n-days:7' },
  { label: 'Last 30 days', value: 'last-n-days:30' },
  { label: 'Last 90 days', value: 'last-n-days:90' },
  { label: 'This month', value: 'this-month' },
  { label: 'Last month', value: 'last-month' },
  { label: 'This quarter', value: 'this-quarter' },
  { label: 'Last quarter', value: 'last-quarter' },
  { label: 'This year', value: 'this-year' },
  { label: 'Custom date', value: null },
] as const

/** One fixed dynamic date keyword. */
export type DynamicDateKeyword = (typeof DYNAMIC_DATE_KEYWORDS)[number]

/** A fixed keyword or a "last-n-days:<n>" preset. */
export type DynamicDateValue = DynamicDateKeyword | `last-n-days:${number}`

/** A parsed dynamic date value, either a keyword or a day count. */
export type ParsedDynamicDateValue =
  { kind: DynamicDateKeyword } | { kind: 'last-n-days'; days: number }

/** A calendar date in the compilation timezone, months 1-12. */
export interface CalendarDate {
  year: number
  month: number
  day: number
}

/** A resolved half-open instant range [start, endExclusive) plus its calendar dates. */
export interface ResolvedDateRange {
  /** Inclusive start instant (UTC). */
  start: Date
  /** Exclusive end instant (UTC) for calendar/relative ranges, or inclusive end for exact datetimes. */
  endExclusive: Date
  /** True when the input specified a full ISO datetime rather than a calendar day or relative range. */
  isExactInstant: boolean
  /** Start calendar date (`YYYY-MM-DD`) in the compilation timezone. */
  startDate: string
  /** Inclusive end calendar date (`YYYY-MM-DD`) in the compilation timezone. */
  endDate: string
}

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
}

/** Parses a supported dynamic date value, or returns null. */
export function parseDynamicDateValue(
  value: string
): ParsedDynamicDateValue | null {
  const keyword = DYNAMIC_DATE_KEYWORDS.find((candidate) => candidate === value)
  if (keyword) return { kind: keyword }

  const lastMatch = LAST_N_DAYS_PATTERN.exec(value)
  if (lastMatch) {
    const days = Number(lastMatch[1])
    if (days >= 1 && days <= MAX_RELATIVE_DAYS) {
      return { kind: 'last-n-days', days }
    }
    return null
  }

  return null
}

/** True when a value is a supported dynamic date value. */
export function isDynamicDateValue(value: unknown): value is DynamicDateValue {
  return typeof value === 'string' && parseDynamicDateValue(value) !== null
}

function isRealCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

/** Parses a "YYYY-MM-DD" calendar date, or returns null. */
export function parseIsoDate(value: string): CalendarDate | null {
  const match = ISO_DATE_PATTERN.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!isRealCalendarDate(year, month, day)) return null

  return { year, month, day }
}

/** True when a value is a valid "YYYY-MM-DD" calendar date. */
export function isValidIsoDate(value: unknown): value is string {
  return typeof value === 'string' && parseIsoDate(value) !== null
}

/** True when a value is an ISO instant with seconds and an explicit offset. */
export function isValidIsoDateTime(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = ISO_DATETIME_PATTERN.exec(value)
  if (!match) return false

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  if (!isRealCalendarDate(year, month, day)) return false
  if (hour > 23 || minute > 59 || second > 59) return false

  const offset = match[8]
  if (offset === undefined) return false
  if (offset !== 'Z') {
    const offsetHours = Number(offset.slice(1, 3))
    const offsetMinutes = Number(offset.slice(4, 6))
    if (offsetHours > 23 || offsetMinutes > 59) return false
  }

  return Number.isFinite(Date.parse(value))
}

/** True when a value is a valid ISO date or ISO instant. */
export function isValidStaticDateValue(value: unknown): value is string {
  return isValidIsoDate(value) || isValidIsoDateTime(value)
}

/** True when a value is a valid ISO date/instant or dynamic preset. */
export function isValidDateValue(value: unknown): value is string {
  return isValidStaticDateValue(value) || isDynamicDateValue(value)
}

/** True when a value is a valid IANA time zone name. */
export function isValidTimeZone(timezone: string): boolean {
  if (!timezone || timezone.trim() !== timezone) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    return true
  } catch {
    return false
  }
}

function formatCalendarDate(date: CalendarDate): string {
  const year = String(date.year).padStart(4, '0')
  const month = String(date.month).padStart(2, '0')
  const day = String(date.day).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function shiftCalendarDate(
  date: CalendarDate,
  deltaDays: number
): CalendarDate {
  const shifted = new Date(
    Date.UTC(date.year, date.month - 1, date.day + deltaDays)
  )
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  }
}

function getZonedDateParts(
  instant: Date,
  timezone: string
): CalendarDate & {
  hour: number
  minute: number
  second: number
  weekdayIndex: number
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  })

  const parts = formatter.formatToParts(instant)
  const values: Record<string, string> = {}
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = part.value
  }

  const rawHour = Number(values.hour)
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number(values.minute),
    second: Number(values.second),
    weekdayIndex: WEEKDAY_INDEX[values.weekday ?? 'Mon'] ?? 0,
  }
}

/**
 * Converts local midnight `(year, month, day, 00:00:00.000)` in `timezone` into
 * the corresponding UTC instant, handling DST offset changes via two-step
 * offset refinement.
 */
function startOfZonedDay(date: CalendarDate, timezone: string): Date {
  const targetWallMs = Date.UTC(date.year, date.month - 1, date.day, 0, 0, 0, 0)
  let candidateMs = targetWallMs

  for (let i = 0; i < 2; i += 1) {
    const zoned = getZonedDateParts(new Date(candidateMs), timezone)
    const zonedWallMs = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second,
      0
    )
    const offsetMs = zonedWallMs - candidateMs
    candidateMs = targetWallMs - offsetMs
  }

  return new Date(candidateMs)
}

function calendarRangeToResolved(
  startCal: CalendarDate,
  endCalInclusive: CalendarDate,
  timezone: string
): ResolvedDateRange {
  const nextDayAfterEnd = shiftCalendarDate(endCalInclusive, 1)
  return {
    start: startOfZonedDay(startCal, timezone),
    endExclusive: startOfZonedDay(nextDayAfterEnd, timezone),
    isExactInstant: false,
    startDate: formatCalendarDate(startCal),
    endDate: formatCalendarDate(endCalInclusive),
  }
}

/** Caller-provided clock, IANA zone, and week start (0 = Sunday; default Monday). */
export interface ResolveDateRangeOptions {
  now: Date
  timeZone?: string
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6
}

function calendarMonthStart(year: number, month: number): CalendarDate {
  const date = new Date(Date.UTC(year, month - 1, 1))
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: 1 }
}

/** Resolve ISO values or presets to UTC. Calendar ranges are half-open; exact instants retain point semantics. */
export function resolveDateRange(
  value: string,
  { now, timeZone: timezone = 'UTC', weekStartsOn = 1 }: ResolveDateRangeOptions
): ResolvedDateRange {
  if (!isValidTimeZone(timezone)) {
    throw new RangeError(`Invalid timezone "${timezone}".`)
  }

  if (isValidIsoDateTime(value)) {
    const instant = new Date(value)
    const parts = getZonedDateParts(instant, timezone)
    const formatted = formatCalendarDate(parts)
    return {
      start: instant,
      endExclusive: instant,
      isExactInstant: true,
      startDate: formatted,
      endDate: formatted,
    }
  }

  const parsedDate = parseIsoDate(value)
  if (parsedDate) {
    return calendarRangeToResolved(parsedDate, parsedDate, timezone)
  }

  const dynamic = parseDynamicDateValue(value)
  if (!dynamic) {
    throw new RangeError(`Invalid date value "${value}".`)
  }

  const zonedNow = getZonedDateParts(now, timezone)
  const today: CalendarDate = {
    year: zonedNow.year,
    month: zonedNow.month,
    day: zonedNow.day,
  }

  switch (dynamic.kind) {
    case 'today':
      return calendarRangeToResolved(today, today, timezone)
    case 'yesterday': {
      const yesterday = shiftCalendarDate(today, -1)
      return calendarRangeToResolved(yesterday, yesterday, timezone)
    }
    case 'this-week':
    case 'last-week': {
      const daysSinceStart = (zonedNow.weekdayIndex + 1 - weekStartsOn + 7) % 7
      const weekStart = shiftCalendarDate(
        today,
        -daysSinceStart - (dynamic.kind === 'last-week' ? 7 : 0)
      )
      const weekEnd = shiftCalendarDate(weekStart, 6)
      return calendarRangeToResolved(weekStart, weekEnd, timezone)
    }
    case 'this-month':
    case 'last-month':
    case 'this-quarter':
    case 'last-quarter':
    case 'this-year':
    case 'last-year': {
      const months = dynamic.kind.endsWith('year')
        ? 12
        : dynamic.kind.endsWith('quarter')
          ? 3
          : 1
      const periodMonth = Math.floor((today.month - 1) / months) * months + 1
      const month =
        periodMonth - (dynamic.kind.startsWith('last-') ? months : 0)
      const start = calendarMonthStart(today.year, month)
      const end = shiftCalendarDate(
        calendarMonthStart(today.year, month + months),
        -1
      )
      return calendarRangeToResolved(start, end, timezone)
    }
    case 'last-n-days': {
      const rangeStart = shiftCalendarDate(today, -(dynamic.days - 1))
      return calendarRangeToResolved(rangeStart, today, timezone)
    }
  }
}

/**
 * Compares two static date values chronologically.
 * For `YYYY-MM-DD`, compares start of day for `from` against end of day for `to`.
 */
export function isStaticDateRangeOrdered(from: string, to: string): boolean {
  const fromRange = resolveDateRange(from, { now: new Date(0) })
  const toRange = resolveDateRange(to, { now: new Date(0) })

  if (toRange.isExactInstant) {
    return fromRange.start.getTime() <= toRange.start.getTime()
  }

  return fromRange.start.getTime() < toRange.endExclusive.getTime()
}
