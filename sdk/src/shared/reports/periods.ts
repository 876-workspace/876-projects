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
  'this-fiscal-year',
  'previous-fiscal-year',
  'custom',
])

export type RelativePeriodKey = z.infer<typeof relativePeriodKeySchema>
export type ReportPeriod = { from: number; to: number }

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

function fiscalYearStart(today: ZonedDate, startMonth: number): ZonedDate {
  const year = today.month < startMonth ? today.year - 1 : today.year
  return { year, month: startMonth, day: 1 }
}

export function resolvePeriod(
  key: RelativePeriodKey,
  options: {
    timezone: string
    fiscalYearStartMonth: number
    now: number
    from?: number
    to?: number
  }
): ReportPeriod {
  if (
    !Number.isInteger(options.fiscalYearStartMonth) ||
    options.fiscalYearStartMonth < 1 ||
    options.fiscalYearStartMonth > 12
  )
    throw new RangeError('Fiscal year start month must be between 1 and 12.')
  if (key === 'custom') {
    if (
      !Number.isInteger(options.from) ||
      !Number.isInteger(options.to) ||
      options.from! >= options.to!
    )
      throw new RangeError('Custom periods require a valid from and to range.')
    return { from: options.from!, to: options.to! }
  }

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
    case 'this-fiscal-year':
      start = fiscalYearStart(today, options.fiscalYearStartMonth)
      end = shiftMonths(start, 12)
      break
    case 'previous-fiscal-year':
      end = fiscalYearStart(today, options.fiscalYearStartMonth)
      start = shiftMonths(end, -12)
      break
  }

  return {
    from: zonedMidnightToUnixSeconds(start, options.timezone),
    to: zonedMidnightToUnixSeconds(end, options.timezone),
  }
}
