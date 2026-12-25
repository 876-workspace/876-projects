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
