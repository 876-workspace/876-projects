import { MAX_TIMINGS_PER_BATCH, type Timing } from './vitals'

/**
 * Timings waiting for the page view's beacon. It lives here, not beside
 * `markTiming`, because the reporter cannot import from `src/lib`.
 */
const queued: Timing[] = []

/** Past the batch cap a timing is dropped: the route refuses a larger batch. */
export function queueTiming(timing: Timing): void {
  if (queued.length < MAX_TIMINGS_PER_BATCH) queued.push(timing)
}

/** Empties the queue. */
export function takeTimings(): Timing[] {
  return queued.splice(0)
}
