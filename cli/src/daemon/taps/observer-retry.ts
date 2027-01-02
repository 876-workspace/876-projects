export const OBSERVER_BACKOFF_INITIAL_MS = 5_000
export const OBSERVER_BACKOFF_MAX_MS = 300_000

/** The refusal of a server for an observer that it stopped and can resume. */
export const isStoppedObserverRefusal = (message: string | null): boolean =>
  /belongs to stopped observer|has already stopped/i.test(message ?? '')

export type ObserverRetryFailure = {
  shouldLog: boolean
  delayMs: number
  reason: string
  failures: number
}

export type ObserverRetryState = {
  canAttempt: () => boolean
  recordFailure: (reason: string) => ObserverRetryFailure
  /** `recovered` is true when a failure had been logged before this success. */
  recordSuccess: () => { recovered: boolean; reason: string | null }
  readonly logged: boolean
  readonly lastReason: string | null
}

/**
 * Per-worker backoff and log-once state for observer registration.
 * Logs the first refusal/failure with its reason, then retries quietly with
 * exponential backoff (5s -> 10s -> 20s -> ... -> 300s cap).
 */
export function createObserverRetryState(
  now: () => number = Date.now,
  options?: { initialMs?: number; maxMs?: number }
): ObserverRetryState {
  const initialMs = options?.initialMs ?? OBSERVER_BACKOFF_INITIAL_MS
  const maxMs = options?.maxMs ?? OBSERVER_BACKOFF_MAX_MS
  let failures = 0
  let nextRetryAtMs = 0
  let logged = false
  let lastReason: string | null = null

  return {
    get logged() {
      return logged
    },
    get lastReason() {
      return lastReason
    },
    canAttempt() {
      return now() >= nextRetryAtMs
    },
    recordFailure(reason: string): ObserverRetryFailure {
      failures += 1
      const delayMs = Math.min(maxMs, initialMs * 2 ** (failures - 1))
      nextRetryAtMs = now() + delayMs
      const shouldLog = !logged
      logged = true
      lastReason = reason
      return { shouldLog, delayMs, reason, failures }
    },
    recordSuccess() {
      const recovered = logged
      const reason = lastReason
      failures = 0
      nextRetryAtMs = 0
      logged = false
      lastReason = null
      return { recovered, reason }
    },
  }
}
