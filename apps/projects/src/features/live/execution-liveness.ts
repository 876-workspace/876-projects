import type {
  ActiveDeliveryWork,
  ActiveExecutionSummary,
  ExecutionPresence,
} from '@876/projects/contracts'

export type RunPhaseTone = 'neutral' | 'good' | 'bad'

// Sentence-case phase pill for a run status. No run numbers or step
// counters — progress lives in the task blocks alone.
export function runPhase(
  status: NonNullable<ActiveDeliveryWork['run']>['status'] | null | undefined
): { label: string; tone: RunPhaseTone } {
  switch (status) {
    case 'verifying':
      return { label: 'Verifying', tone: 'good' }
    case 'implementing':
      return { label: 'Implementing', tone: 'neutral' }
    case 'planning':
      return { label: 'Planning', tone: 'neutral' }
    case 'ready':
      return { label: 'Ready', tone: 'neutral' }
    case 'proposed':
      return { label: 'Proposed', tone: 'neutral' }
    case 'blocked':
      return { label: 'Blocked', tone: 'bad' }
    case 'failed':
      return { label: 'Failed', tone: 'bad' }
    case 'completed':
      return { label: 'Completed', tone: 'good' }
    case 'canceled':
      return { label: 'Canceled', tone: 'neutral' }
    default:
      return { label: 'Working', tone: 'neutral' }
  }
}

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

// A strict live lease: running status plus unexpired live presence. Used by
// every live surface so agent counts and dots agree on what "live" means.
export function isExecutionLive(
  execution: Pick<ActiveExecutionSummary, 'status' | 'presence'>,
  nowSeconds: number
): boolean {
  return (
    execution.status === 'running' &&
    execution.presence?.state === 'live' &&
    execution.presence.expiresAt !== null &&
    execution.presence.expiresAt >= nowSeconds
  )
}

export function workExecutions(
  work: ActiveDeliveryWork
): ActiveExecutionSummary[] {
  return [
    ...new Map(
      [
        ...(work.orchestrator ? [work.orchestrator] : []),
        ...work.activeExecutions,
      ].map((execution) => [execution.id, execution])
    ).values(),
  ]
}

/** Replacement roots are execution history; only parent links prove delegation. */
export function executionChildren(executions: ActiveExecutionSummary[]) {
  const ids = new Set(executions.map((execution) => execution.id))
  return executions.filter(
    (execution) =>
      execution.parentExecutionId != null &&
      ids.has(execution.parentExecutionId)
  )
}

export function leadExecution(
  executions: ActiveExecutionSummary[],
  now: number
) {
  const roots = executions.filter(
    (execution) => execution.parentExecutionId == null
  )
  return [...(roots.length ? roots : executions)].sort(
    (a, b) =>
      Number(isExecutionLive(b, now)) - Number(isExecutionLive(a, now)) ||
      Number(b.status === 'running') - Number(a.status === 'running') ||
      (b.startedAt ?? 0) - (a.startedAt ?? 0) ||
      a.id.localeCompare(b.id)
  )[0]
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
    return lastSeen(b) - lastSeen(a) || a.id.localeCompare(b.id)
  })[0]
}
