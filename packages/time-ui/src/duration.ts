const MAX_INPUT_LENGTH = 32
const MAX_HOURS = 999
const MAX_BARE_MINUTES = 99_999

const HMSHAPE = /^(\d{1,4}):(\d{1,2})$/
const HOURS_MINUTES =
  /^(?:(\d{1,4}(?:\.\d{1,2})?)\s*h(?:rs?)?)?\s*(?:(\d{1,4})\s*m(?:ins?)?)?$/i
const DECIMAL_HOURS = /^(\d{1,4}(?:\.\d{1,2})?)\s*h(?:rs?)?$/i
const BARE_DECIMAL = /^(\d{1,4}\.\d{1,2})$/
const BARE_MINUTES = /^(\d{1,5})$/

/**
 * Parses a human duration entry into whole minutes.
 *
 * Accepted shapes: `H:MM` (`2:30`), decimal hours (`2.5`, `1.5h`), hour/minute
 * parts (`2h 30m`, `2h`, `150m`), and a bare integer meaning minutes (`150`).
 * Anything else — negatives, seconds, exponents, commas, unit soup — returns
 * `null` so the host form can show a field error. Never throws, never evals.
 */
export function parseDurationToMinutes(input: string): number | null {
  const text = input.trim()
  if (text.length === 0 || text.length > MAX_INPUT_LENGTH) return null

  const colon = HMSHAPE.exec(text)
  if (colon) {
    const hours = Number(colon[1])
    const minutes = Number(colon[2])
    if (hours > MAX_HOURS || minutes > 59) return null
    return hours * 60 + minutes
  }

  if (text.includes(':')) return null

  const decimal = DECIMAL_HOURS.exec(text) ?? BARE_DECIMAL.exec(text)
  if (decimal) {
    const hours = Number(decimal[1])
    if (!Number.isFinite(hours) || hours > MAX_HOURS) return null
    return Math.round(hours * 60)
  }

  const parts = HOURS_MINUTES.exec(text)
  if (parts && (parts[1] !== undefined || parts[2] !== undefined)) {
    const hours = parts[1] === undefined ? 0 : Number(parts[1])
    const minutes = parts[2] === undefined ? 0 : Number(parts[2])
    if (
      !Number.isFinite(hours) ||
      !Number.isFinite(minutes) ||
      hours > MAX_HOURS
    )
      return null
    return Math.round(hours * 60) + minutes
  }

  const bare = BARE_MINUTES.exec(text)
  if (bare) {
    const minutes = Number(bare[1])
    if (minutes > MAX_BARE_MINUTES) return null
    return minutes
  }

  return null
}

/** Formats whole minutes as `H:MM` (`150` → `"2:30"`). */
export function formatMinutesToHMM(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) return '0:00'
  const whole = Math.floor(minutes)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** Formats a running-timer elapsed span as `M:SS` or `H:MM:SS`. */
export function formatElapsedTick(totalSeconds: number): string {
  const clamped = Number.isFinite(totalSeconds)
    ? Math.max(0, Math.floor(totalSeconds))
    : 0
  const hours = Math.floor(clamped / 3600)
  const minutes = Math.floor((clamped % 3600) / 60)
  const seconds = clamped % 60
  const mm = String(minutes).padStart(hours > 0 ? 2 : 1, '0')
  const ss = String(seconds).padStart(2, '0')
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
}
