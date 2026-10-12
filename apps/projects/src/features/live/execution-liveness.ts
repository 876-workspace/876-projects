import type {
  ActiveExecutionSummary,
  ExecutionPresence,
} from '@876/projects/contracts'

const PRESENCE_ORDER: Record<ExecutionPresence['state'], number> = {
  live: 0,
  recent: 1,
  idle: 2,
  stale: 3,
  offline: 4,
}

/**
 * Observed liveness rank. Lower is livelier. A `running` status alone never
 * proves liveness — only a fresh observed lease does; everything else falls
 * back to presence recency, then last activity.
 */
export function livenessRank(execution: ActiveExecutionSummary): number {
  return PRESENCE_ORDER[execution.presence?.state ?? 'offline']
}

export function isObservedLive(execution: ActiveExecutionSummary): boolean {
  return execution.presence?.state === 'live'
}

function lastSeen(execution: ActiveExecutionSummary): number {
  return Math.max(
    execution.presence?.lastActivityAt ?? 0,
    execution.lastActivityAt ?? 0
  )
}

/**
 * Pick the execution to feature: live lease first, then presence recency,
 * then most recent activity. Never prefers a bare `running` status.
 */
export function mostLiveExecution(
  executions: ActiveExecutionSummary[]
): ActiveExecutionSummary | undefined {
  return [...executions].sort((a, b) => {
    const rank = livenessRank(a) - livenessRank(b)
    if (rank !== 0) return rank
    return lastSeen(b) - lastSeen(a)
  })[0]
}
