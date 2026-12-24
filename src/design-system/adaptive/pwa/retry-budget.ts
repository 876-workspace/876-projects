export const RETRY_BUDGET_KEY = '876_connection_retries'
/** Automatic retries before the viewer sees a message. */
export const MAX_AUTOMATIC_RETRIES = 3
/** Failures further apart than this are separate incidents. */
const INCIDENT_MS = 60_000

type Budget = { count: number; at: number }

function read(now: number): Budget {
  try {
    const saved = JSON.parse(
      window.sessionStorage.getItem(RETRY_BUDGET_KEY) ?? 'null'
    ) as Budget | null
    if (saved && now - saved.at < INCIDENT_MS) return saved
  } catch {
    // Storage is blocked or holds something else: start a new incident.
  }
  return { count: 0, at: now }
}

/** Automatic retries already spent on the current incident. */
export function retriesSpent(now = Date.now()): number {
  return read(now).count
}

/**
 * Records one automatic retry. It lives in session storage because each retry
 * can remount the error page, or reload the document. Returns false when
 * storage is unavailable, so a caller never retries without a limit.
 */
export function spendRetry(now = Date.now()): boolean {
  try {
    window.sessionStorage.setItem(
      RETRY_BUDGET_KEY,
      JSON.stringify({ count: read(now).count + 1, at: now })
    )
    return true
  } catch {
    return false
  }
}

export function clearRetries(): void {
  try {
    window.sessionStorage.removeItem(RETRY_BUDGET_KEY)
  } catch {
    // Nothing was stored.
  }
}
