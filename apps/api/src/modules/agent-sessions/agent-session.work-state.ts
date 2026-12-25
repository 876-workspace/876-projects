/** What an agent run looks like to the person who started it. */
export type AgentWorkState =
  | 'running'
  | 'needs-input'
  | 'needs-approval'
  | 'failed'
  | 'stale'
  | 'ready-for-review'
  | 'canceled'

/** How long a finished Run stays "ready for review" before it drops off My Work. */
export const READY_FOR_REVIEW_WINDOW_SECONDS = 7 * 24 * 60 * 60

const FAILED_EXECUTION_STATUSES: ReadonlySet<string> = new Set([
  'failed',
  'killed',
  'interrupted',
  'quota-exhausted',
])
const LIVE_EXECUTION_STATUSES: ReadonlySet<string> = new Set([
  'queued',
  'running',
])
const TERMINAL_RUN_STATUSES: ReadonlySet<string> = new Set([
  'completed',
  'canceled',
  'failed',
])

export type AgentWorkStateInput = {
  runStatus: string
  runCompletedAt: number | null
  /** The Run's newest Execution, if it has one. */
  latestExecution: { id: string; status: string } | null
  /**
   * Execution ids with fresh presence: the set `listActiveAgentSessions` returns,
   * the same one Live View and the fleet board use. Never recompute freshness here.
   */
  activeExecutionIds: ReadonlySet<string>
  /** An open Decision on this Run is waiting for its creator. */
  hasOpenDecision: boolean
  /** The Run's Issue was closed by an agent. */
  issueClosedByAgent: boolean
  now: number
}

/**
 * The seven agent states My Work shows for a Run I created, or `null` when the
 * Run is between Executions (nothing to show). Execution waiting on input has
 * no source in the Run or Execution model yet, so `needs-input` is never
 * returned here.
 */
export function resolveAgentWorkState(
  input: AgentWorkStateInput
): AgentWorkState | null {
  if (input.runStatus === 'canceled') return 'canceled'
  const terminal = TERMINAL_RUN_STATUSES.has(input.runStatus)
  if (!terminal && input.hasOpenDecision) return 'needs-approval'
  if (input.runStatus === 'failed') return 'failed'
  if (input.runStatus === 'completed') {
    const completedAt = input.runCompletedAt
    return input.issueClosedByAgent &&
      completedAt !== null &&
      input.now - completedAt < READY_FOR_REVIEW_WINDOW_SECONDS
      ? 'ready-for-review'
      : null
  }
  const latest = input.latestExecution
  if (!latest) return null
  if (FAILED_EXECUTION_STATUSES.has(latest.status)) return 'failed'
  if (!LIVE_EXECUTION_STATUSES.has(latest.status)) return null
  if (latest.status === 'queued') return 'running'
  return input.activeExecutionIds.has(latest.id) ? 'running' : 'stale'
}
