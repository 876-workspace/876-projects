/**
 * Bounded background reconcile. Opening an Issue repeatedly must not exhaust
 * GitHub's rate limit: one run per pull request per cooldown, and a small cap
 * on concurrent runs. State is per process; a second instance may add at most
 * one extra run per cooldown window.
 */
export const RECONCILE_COOLDOWN_MS = 60_000
export const MAX_CONCURRENT_RECONCILES = 4

const lastStarted = new Map<string, number>()
let running = 0

export function scheduleReconcile(
  key: string,
  run: () => Promise<unknown>,
  nowMs = Date.now()
): boolean {
  const previous = lastStarted.get(key)
  if (previous !== undefined && nowMs - previous < RECONCILE_COOLDOWN_MS)
    return false
  if (running >= MAX_CONCURRENT_RECONCILES) return false
  lastStarted.set(key, nowMs)
  // Keep the map bounded.
  if (lastStarted.size > 1000)
    for (const [k, at] of lastStarted)
      if (nowMs - at >= RECONCILE_COOLDOWN_MS) lastStarted.delete(k)
  running++
  void run()
    .catch(() => undefined)
    .finally(() => {
      running--
    })
  return true
}

export function resetReconcileScheduleForTests() {
  lastStarted.clear()
  running = 0
}
