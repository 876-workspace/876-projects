/**
 * Fleet times in the viewer's own time zone. Every clock time on the Fleet
 * pages comes from here, so no surface shows UTC by accident. When the zone is
 * not known yet (the server render), times read in UTC and say so.
 */

const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(
  timeZone: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = `${timeZone}|${JSON.stringify(options)}`
  let cached = formatters.get(key)
  if (!cached) {
    cached = new Intl.DateTimeFormat('en-US', { ...options, timeZone })
    formatters.set(key, cached)
  }
  return cached
}

function zoneOf(timeZone: string | undefined): string {
  return timeZone ?? 'UTC'
}

function suffix(timeZone: string | undefined): string {
  return timeZone ? '' : ' UTC'
}

/** Seconds the zone is ahead of UTC at `at` (negative west of Greenwich). */
export function zoneOffsetSeconds(at: number, timeZone: string): number {
  const parts = formatter(timeZone, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date(at * 1000))
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((entry) => entry.type === type)?.value ?? 0)
  const asUtc = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second')
  )
  return Math.round(asUtc / 1000 - Math.floor(at))
}

/** Midnight at the start of the zone's calendar day that holds `at`. */
export function startOfZonedDay(at: number, timeZone = 'UTC'): number {
  const offset = zoneOffsetSeconds(at, timeZone)
  const localMidnight = Math.floor((at + offset) / DAY) * DAY
  // Re-read the offset at midnight so a daylight-saving change that day lands
  // on the real local midnight.
  return localMidnight - zoneOffsetSeconds(localMidnight - offset, timeZone)
}

/** Monday midnight of the zone's week that holds `at`. */
export function startOfZonedWeek(at: number, timeZone = 'UTC'): number {
  const day = startOfZonedDay(at, timeZone)
  const offset = zoneOffsetSeconds(day, timeZone)
  // Days since Monday, from the local calendar date (1970-01-01 was a Thursday).
  const weekday = (Math.floor((day + offset) / DAY) + 3) % 7
  return startOfZonedDay(day - weekday * DAY + 12 * HOUR, timeZone)
}

/** `8:32 PM` in the viewer's zone; `8:32 PM UTC` before the zone is known. */
export function formatClock(at: number, timeZone?: string): string {
  return (
    formatter(zoneOf(timeZone), { hour: 'numeric', minute: '2-digit' }).format(
      new Date(at * 1000)
    ) + suffix(timeZone)
  )
}

/** `16 Dec` in the viewer's zone. */
export function formatDay(at: number, timeZone?: string): string {
  const parts = formatter(zoneOf(timeZone), {
    day: 'numeric',
    month: 'short',
  }).formatToParts(new Date(at * 1000))
  const day = parts.find((entry) => entry.type === 'day')?.value ?? ''
  const month = parts.find((entry) => entry.type === 'month')?.value ?? ''
  return `${day} ${month}`
}

/**
 * A future time, read the way a person would say it:
 * `in 25 min`, `8:32 PM`, `Thu 12:00 PM`, then `16 Dec`.
 */
export function formatWhen(at: number, now: number, timeZone?: string): string {
  const ahead = at - now
  if (ahead <= 0) return 'now'
  if (ahead < HOUR) return `in ${Math.max(1, Math.round(ahead / MINUTE))} min`
  const zone = zoneOf(timeZone)
  if (startOfZonedDay(at, zone) === startOfZonedDay(now, zone))
    return formatClock(at, timeZone)
  if (ahead < 7 * DAY) {
    const weekday = formatter(zone, { weekday: 'short' }).format(
      new Date(at * 1000)
    )
    return `${weekday} ${formatClock(at, timeZone)}`
  }
  return formatDay(at, timeZone)
}

/** `2 min`, `3 hours`, `4 days` for a span in seconds. */
export function formatSpan(seconds: number): string {
  const value = Math.max(0, seconds)
  if (value < MINUTE) return 'under a minute'
  if (value < HOUR) return `${Math.round(value / MINUTE)} min`
  if (value < DAY) {
    const hours = Math.round(value / HOUR)
    return `${hours} hour${hours === 1 ? '' : 's'}`
  }
  const days = Math.round(value / DAY)
  return `${days} day${days === 1 ? '' : 's'}`
}

/** `just now`, `2 min ago`, `4 days ago`. */
export function formatAgo(at: number, now: number): string {
  const seconds = now - at
  return seconds < MINUTE ? 'just now' : `${formatSpan(seconds)} ago`
}

/** The zone's short name for headers, like `EST` or `GMT+1`. */
export function zoneName(at: number, timeZone?: string): string {
  if (!timeZone) return 'UTC'
  return (
    formatter(timeZone, { timeZoneName: 'short' })
      .formatToParts(new Date(at * 1000))
      .find((entry) => entry.type === 'timeZoneName')?.value ?? timeZone
  )
}
