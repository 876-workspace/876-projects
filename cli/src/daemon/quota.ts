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
  now: number = Math.floor(Date.now() / 1000)
): number | null {
  if (!text || typeof text !== 'string') return null

  // Case 1: "Resets in 160h28m", "resets in 45m", "resets in 30s", "resets in 2h"
  const resetsInCompound =
    /[Rr]esets?\s+in\s+(?:(\d+)\s*h(?:ours?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?\s*(?:(\d+)\s*s(?:ec(?:ond)?s?)?)?/i.exec(
      text
    )
  if (
    resetsInCompound &&
    (resetsInCompound[1] || resetsInCompound[2] || resetsInCompound[3])
  ) {
    const hours = parseInt(resetsInCompound[1] ?? '0', 10)
    const minutes = parseInt(resetsInCompound[2] ?? '0', 10)
    const seconds = parseInt(resetsInCompound[3] ?? '0', 10)
    const totalSeconds = hours * 3600 + minutes * 60 + seconds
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

  // Case 6: "limit resets at 5:00 PM UTC" / "resets at 17:00 UTC"
  const timeOfDayMatch =
    /(?:limit\s+)?resets?\s+at\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?(?:\s+(UTC|GMT|Z))?/i.exec(
      text
    )
  if (timeOfDayMatch && timeOfDayMatch[1] && timeOfDayMatch[2]) {
    let hours = parseInt(timeOfDayMatch[1], 10)
    const minutes = parseInt(timeOfDayMatch[2], 10)
    const seconds = timeOfDayMatch[3] ? parseInt(timeOfDayMatch[3], 10) : 0
    const meridiem = timeOfDayMatch[4]?.toUpperCase()
    if (meridiem === 'PM' && hours < 12) {
      hours += 12
    } else if (meridiem === 'AM' && hours === 12) {
      hours = 0
    }
    const nowDate = new Date(now * 1000)
    const target = Date.UTC(
      nowDate.getUTCFullYear(),
      nowDate.getUTCMonth(),
      nowDate.getUTCDate(),
      hours,
      minutes,
      seconds
    )
    let targetSeconds = Math.floor(target / 1000)
    if (targetSeconds <= now) {
      targetSeconds += 86400 // advance to next day
    }
    return targetSeconds
  }

  return null
}
