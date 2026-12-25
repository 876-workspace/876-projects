export type TimeContext = {
  locale: string
  timeZone: string
  /** Milliseconds since the epoch. */
  now: number
}

const MS_PER_DAY = 86_400_000

type DayParts = { year: number; month: number; day: number }

function dayParts(ms: number, { locale, timeZone }: TimeContext): DayParts {
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    numberingSystem: 'latn',
  }).formatToParts(new Date(ms))
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value)
  return { year: read('year'), month: read('month'), day: read('day') }
}

/** Calendar days between the entry's day and today in the viewer's time zone. */
export function daysAgo(ms: number, context: TimeContext): number {
  const entry = dayParts(ms, context)
  const today = dayParts(context.now, context)
  const entryDay = Date.UTC(entry.year, entry.month - 1, entry.day)
  const todayDay = Date.UTC(today.year, today.month - 1, today.day)
  return Math.round((todayDay - entryDay) / MS_PER_DAY)
}

/** A stable key for the entry's calendar day. */
export function dayKey(ms: number, context: TimeContext): string {
  const { year, month, day } = dayParts(ms, context)
  return `${year}-${month}-${day}`
}

function isThisYear(ms: number, context: TimeContext): boolean {
  return dayParts(ms, context).year === dayParts(context.now, context).year
}

function format(
  ms: number,
  { locale, timeZone }: TimeContext,
  options: Intl.DateTimeFormatOptions
): string {
  return new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(
    new Date(ms)
  )
}

function formatClock(ms: number, context: TimeContext): string {
  return format(ms, context, { hour: 'numeric', minute: '2-digit' })
}

function formatMonthDay(
  ms: number,
  context: TimeContext,
  month: 'long' | 'short'
): string {
  return format(ms, context, {
    month,
    day: 'numeric',
    ...(isThisYear(ms, context) ? {} : { year: 'numeric' }),
  })
}

/** "Today", "Yesterday", "Tuesday", "December 2", "December 2, 2025". */
export function formatDayHeading(ms: number, context: TimeContext): string {
  const days = daysAgo(ms, context)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days > 1 && days < 7) return format(ms, context, { weekday: 'long' })
  return formatMonthDay(ms, context, 'long')
}

/** Inside a day group the heading carries the date, so only the clock shows. */
export function formatGroupedTime(ms: number, context: TimeContext): string {
  return formatClock(ms, context)
}

/** "Today, 2:41 PM", "Yesterday, 9:12 AM", "Dec 8, 8:55 AM". */
export function formatStandaloneTime(ms: number, context: TimeContext): string {
  const days = daysAgo(ms, context)
  const clock = formatClock(ms, context)
  if (days === 0) return `Today, ${clock}`
  if (days === 1) return `Yesterday, ${clock}`
  return `${formatMonthDay(ms, context, 'short')}, ${clock}`
}

/** The time's hover title. Never with seconds. */
export function formatFullDateTime(ms: number, context: TimeContext): string {
  return format(ms, context, { dateStyle: 'full', timeStyle: 'short' })
}
