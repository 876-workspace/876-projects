import { queueTiming } from '@/design-system/adaptive/pwa/timing-queue'
import {
  MAX_TIMING_MS,
  type Timing,
  type TimingName,
} from '@/design-system/adaptive/pwa/vitals'

/** `frame-visible` is recorded once for each document. */
let frameMarked = false

/**
 * Records that the thing `name` describes is on screen. It goes out with the
 * page view's vitals and adds no request.
 *
 * `since` is when the wait began, on `performance.now()`'s clock; leave it out
 * to measure from navigation start. `frame-visible` takes the document's first
 * contentful paint, so a late hydration does not count against it.
 */
export function markTiming(name: TimingName, since = 0): void {
  if (name !== 'frame-visible') {
    record(name, performance.now() - since)
    return
  }

  if (frameMarked) return
  frameMarked = true

  // A hidden page does not paint, and a frame reached by an in-app move was not
  // what this document painted first.
  if (document.visibilityState === 'hidden' || !isLoadedPage()) return

  // Two frames: the first runs before the paint, the second after it.
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      record(name, firstContentfulPaint() ?? performance.now() - since)
    )
  )
}

function record(name: TimingName, value: number): void {
  if (!(value >= 0 && value <= MAX_TIMING_MS)) return

  queueTiming({
    name,
    value: Math.round(value),
    launch: launchMode(),
    worker: workerState(),
  })
}

function navigationEntry(): PerformanceNavigationTiming | undefined {
  return performance.getEntriesByType?.('navigation')[0] as
    PerformanceNavigationTiming | undefined
}

/** Whether the address shown is still the one the document was loaded at. */
function isLoadedPage(): boolean {
  const loaded = navigationEntry()?.name
  if (!loaded || !URL.canParse(loaded)) return true
  return new URL(loaded).pathname === window.location.pathname
}

function firstContentfulPaint(): number | undefined {
  return performance.getEntriesByName?.('first-contentful-paint')[0]?.startTime
}

function launchMode(): Timing['launch'] {
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  return standalone ? 'installed' : 'browser'
}

/** The Worker that served this document, from its `Server-Timing` header. */
function workerState(): Timing['worker'] {
  const state = navigationEntry()?.serverTiming?.find(
    (entry) => entry.name === 'worker'
  )?.description

  if (state === 'cold') return 'cold'
  return state?.startsWith('warm-') ? 'warm' : 'unknown'
}
