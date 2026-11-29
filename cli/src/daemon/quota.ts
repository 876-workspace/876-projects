/**
 * Quota and rate-limit reset parser.
 * Extracts epoch seconds from error messages, retry headers, or reset notices.
 */

/**
 * Parse rate limit / quota reset information from error messages or headers.
 * Returns epoch seconds when the quota is expected to reset, or null if no reset time could be extracted.
 */
export function parseQuotaReset(
  text: string,
  now: number = Math.floor(Date.now() / 1000),
  options: { timeZone?: string } = {}
): number | null {
  if (!text || typeof text !== 'string') return null

  // Case 1: "Resets in 160h28m", "resets in 45m", "resets in 30s", "resets in 2h"
  const resetsInCompound =
    /[Rr]esets?\s+in\s+(?:(\d+)\s*d(?:ays?)?)?\s*(?:(\d+)\s*h(?:ours?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?\s*(?:(\d+)\s*s(?:ec(?:ond)?s?)?)?/i.exec(
      text
    )
  if (
    resetsInCompound &&
    (resetsInCompound[1] || resetsInCompound[2] || resetsInCompound[3] || resetsInCompound[4])
  ) {
    const days = parseInt(resetsInCompound[1] ?? '0', 10)
    const hours = parseInt(resetsInCompound[2] ?? '0', 10)
    const minutes = parseInt(resetsInCompound[3] ?? '0', 10)
    const seconds = parseInt(resetsInCompound[4] ?? '0', 10)
    const totalSeconds = days * 86400 + hours * 3600 + minutes * 60 + seconds
    if (totalSeconds > 0) {
      return now + totalSeconds
    }
  }

  // Case 2: "try again in 3 hours" / "try again in 45 minutes" / "try again in 120 seconds"
  const tryAgain =
    /[Tt]ry\s+again\s+in\s+(\d+)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)?/i.exec(
      text
    )
  if (tryAgain && tryAgain[1]) {
    const val = parseInt(tryAgain[1], 10)
    const unit = (tryAgain[2] ?? 's').toLowerCase()
    let multiplier = 1
    if (unit.startsWith('h')) multiplier = 3600
    else if (unit.startsWith('m')) multiplier = 60
    return now + val * multiplier
  }

  // Case 3: "retry after 120 seconds" / "retry after 5 minutes"
  const retryAfter =
    /[Rr]etry\s+after\s+(\d+)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)?/i.exec(
      text
    )
  if (retryAfter && retryAfter[1]) {
    const val = parseInt(retryAfter[1], 10)
    const unit = (retryAfter[2] ?? 's').toLowerCase()
    let multiplier = 1
    if (unit.startsWith('h')) multiplier = 3600
    else if (unit.startsWith('m')) multiplier = 60
    return now + val * multiplier
  }

  // Case 4: "Retry-After: 120" (standard HTTP header)
  const headerRetryAfter = /Retry-After:\s*(\d+)/i.exec(text)
  if (headerRetryAfter && headerRetryAfter[1]) {
    const seconds = parseInt(headerRetryAfter[1], 10)
    return now + seconds
  }

  // Case 5: "resets at 2026-11-08T22:35:00Z" (ISO timestamp)
  const isoMatch =
    /[Rr]esets?\s+at\s+(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2}))/i.exec(
      text
    )
  if (isoMatch && isoMatch[1]) {
    const parsed = Date.parse(isoMatch[1])
    if (!isNaN(parsed)) {
      return Math.floor(parsed / 1000)
    }
  }

  // Case 6: "try again at Nov 15th 2:08 AM", "resets at 5:00 PM UTC", "resets at 17:00".
  // A time with no zone is read in the machine's time zone; the next
  // occurrence wins, and a date already past rolls to the next year.
  const absolute = parseAbsoluteReset(text, now, options.timeZone)
  if (absolute !== null) return absolute

  return null
}

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
]

const ABSOLUTE_RESET =
  /(?:try\s+again\s+at|(?:limit\s+)?resets?(?:\s+at)?)\s+(?:(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?|(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s+(\d{4}))?)(?:,?\s+(?:at\s+)?)?)?(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*([AaPp][Mm])?(?:\s*\(?\s*(UTC|GMT|Z|[A-Za-z]+\/[A-Za-z_+\-0-9]+)\s*\)?)?/i

/** The offset of `timeZone` from UTC at `utcMs`, in ms. */
function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(utcMs))
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value)
  return (
    Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour'),
      get('minute'),
      get('second')
    ) -
    Math.floor(utcMs / 1000) * 1000
  )
}

type Wall = {
  year: number
  month: number
  day: number
  hours: number
  minutes: number
  seconds: number
}

/** Epoch seconds of a wall-clock time in a zone: local, UTC or an IANA name. */
function wallToEpoch(wall: Wall, zone: string | undefined): number | null {
  const { year, month, day, hours, minutes, seconds } = wall
  if (!zone) {
    const date = new Date(year, month, day, hours, minutes, seconds)
    return Number.isNaN(date.getTime()) ? null : Math.floor(date.getTime() / 1000)
  }
  const utcGuess = Date.UTC(year, month, day, hours, minutes, seconds)
  if (/^(?:utc|gmt|z)$/i.test(zone)) return Math.floor(utcGuess / 1000)
  try {
    let ms = utcGuess - zoneOffsetMs(utcGuess, zone)
    ms = utcGuess - zoneOffsetMs(ms, zone)
    return Math.floor(ms / 1000)
  } catch {
    return null
  }
}

/** The wall-clock date parts of `now` in a zone (local when none). */
function wallNow(now: number, zone: string | undefined): Wall {
  if (!zone || /^(?:utc|gmt|z)$/i.test(zone)) {
    const date = new Date(now * 1000)
    return zone
      ? {
          year: date.getUTCFullYear(),
          month: date.getUTCMonth(),
          day: date.getUTCDate(),
          hours: 0,
          minutes: 0,
          seconds: 0,
        }
      : {
          year: date.getFullYear(),
          month: date.getMonth(),
          day: date.getDate(),
          hours: 0,
          minutes: 0,
          seconds: 0,
        }
  }
  const shifted = new Date(now * 1000 + zoneOffsetMs(now * 1000, zone))
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    hours: 0,
    minutes: 0,
    seconds: 0,
  }
}

function parseAbsoluteReset(
  text: string,
  now: number,
  defaultZone: string | undefined
): number | null {
  const match = ABSOLUTE_RESET.exec(text)
  if (!match) return null
  const [, monthA, dayA, yearA, dayB, monthB, yearB, hh, mm, ss, meridiem, zone] =
    match
  const monthName = monthA ?? monthB
  const hasClock = mm !== undefined || meridiem !== undefined
  // A bare number after "resets" is not a time of day.
  if (!hasClock) return null
  let hours = parseInt(hh ?? '0', 10)
  const minutes = parseInt(mm ?? '0', 10)
  const seconds = parseInt(ss ?? '0', 10)
  const period = meridiem?.toUpperCase()
  if (period === 'PM' && hours < 12) hours += 12
  else if (period === 'AM' && hours === 12) hours = 0
  if (hours > 23 || minutes > 59 || seconds > 59) return null
  const resolvedZone = zone ?? defaultZone
  let today: Wall
  try { today = wallNow(now, resolvedZone) } catch { return null }
  if (monthName) {
    const month = MONTHS.indexOf(monthName.toLowerCase())
    const day = parseInt(dayA ?? dayB ?? '1', 10)
    const explicitYear = yearA ?? yearB
    const year = explicitYear ? parseInt(explicitYear, 10) : today.year
    if (day < 1 || day > new Date(Date.UTC(year, month + 1, 0)).getUTCDate()) return null
    let epoch = wallToEpoch(
      { year, month, day, hours, minutes, seconds },
      resolvedZone
    )
    if (epoch !== null && epoch <= now && !explicitYear)
      epoch = wallToEpoch(
        { year: year + 1, month, day, hours, minutes, seconds },
        resolvedZone
      )
    return epoch
  }
  let epoch = wallToEpoch(
    { ...today, hours, minutes, seconds },
    resolvedZone
  )
  if (epoch !== null && epoch <= now)
    epoch = wallToEpoch(
      { ...today, day: today.day + 1, hours, minutes, seconds },
      resolvedZone
    )
  return epoch
}
