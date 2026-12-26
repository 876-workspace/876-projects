/**
 * The order of the live lists, for the API and for whoever applies changes to a
 * list it holds. Part of the browser contracts, so it imports types only.
 */
import type { LiveState } from './types/live-records.js'

/** What places a record in its list. */
export interface LiveOrdered {
  id: string
  state: LiveState
  /**
   * Unix seconds, null until the record has begun. A caller that knows when the
   * record was made passes that instead of null.
   */
  started_at: number | null
  queue?: { since: number } | null
}

const STATE_ORDER: Record<LiveState, number> = {
  running: 0,
  queued: 1,
  failed: 2,
  finished: 3,
}

// A state this build does not know comes last.
const rank = (state: LiveState) => STATE_ORDER[state] ?? 4

// Without any time a record counts as the newest: it has only just been made.
const begun = (record: LiveOrdered) =>
  record.started_at ?? record.queue?.since ?? Number.MAX_SAFE_INTEGER

/** Orchestrators: newest start first, then the id. */
export function compareLiveOrchestrators(a: LiveOrdered, b: LiveOrdered) {
  return begun(b) - begun(a) || a.id.localeCompare(b.id)
}

/** Agents: running, queued, failed, finished; within each as orchestrators. */
export function compareLiveAgents(a: LiveOrdered, b: LiveOrdered) {
  return rank(a.state) - rank(b.state) || compareLiveOrchestrators(a, b)
}
