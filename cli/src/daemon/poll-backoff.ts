/** First delay while the daemon is idle after activity. */
export const POLL_MIN_MS = 5_000
/** Idle command polls start no faster than this; queued work waits at most one poll. */
export const COMMAND_POLL_MIN_MS = 15_000
/** Longest delay between command polls while idle. */
export const POLL_MAX_MS = 60_000
/** While this machine has managed workers, a cancel is picked up this soon. */
export const COMMAND_POLL_BUSY_MAX_MS = 30_000
/** Just after remote work arrived, more is likely: pick it up within 10 s. */
export const COMMAND_POLL_WARM_MS = 9_000
export const COMMAND_WARM_WINDOW_MS = 5 * 60_000
/** Runtime capabilities are asked for again after this long. */
export const CAPABILITIES_TTL_MS = 5 * 60_000
/** Unchanged reports (capabilities, accounts) go out at most this often. */
export const REPORT_MIN_INTERVAL_MS = 60_000

/**
 * Exponential backoff for an idle poll loop: 5 s, 10 s, 20 s, 40 s, then 60 s.
 * Any command or local activity calls `reset`, so a busy daemon polls at 5 s.
 */
export function createPollBackoff(
  options: { minMs?: number; maxMs?: number } = {}
) {
  const minMs = options.minMs ?? POLL_MIN_MS
  const maxMs = options.maxMs ?? POLL_MAX_MS
  let current = minMs
  return {
    /** Delay before the next poll; each call doubles the following one. */
    next(): number {
      const delay = current
      current = Math.min(maxMs, current * 2)
      return delay
    },
    reset(): void {
      current = minMs
    },
    get currentMs(): number {
      return current
    },
  }
}

/**
 * Sends a value at most once per `intervalMs` unless it changed. Returns true
 * when the caller should send now; call `sent` after a successful send.
 */
export function createChangeThrottle(options: {
  intervalMs?: number
  now?: () => number
}) {
  const intervalMs = options.intervalMs ?? REPORT_MIN_INTERVAL_MS
  const now = options.now ?? Date.now
  const last = new Map<string, { signature: string; at: number }>()
  return {
    shouldSend(key: string, value: unknown): boolean {
      const previous = last.get(key)
      if (!previous) return true
      if (previous.signature !== JSON.stringify(value)) return true
      return now() - previous.at >= intervalMs
    },
    sent(key: string, value: unknown): void {
      last.set(key, { signature: JSON.stringify(value), at: now() })
    },
  }
}
