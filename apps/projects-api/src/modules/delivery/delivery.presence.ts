import type {
  ActiveDeliveryWork,
  ActiveExecutionSummary,
  ExecutionPresence,
} from '@876/projects/contracts'
import { LIVE_EXECUTION_TTL_SECONDS } from '@876/projects/contracts'
export { LIVE_EXECUTION_TTL_SECONDS } from '@876/projects/contracts'

export const PRESENCE_HEARTBEAT_TARGET_SECONDS = 25
export const RECENT_EXECUTION_TTL_SECONDS = 5 * 60
export const IDLE_EXECUTION_TTL_SECONDS = 30 * 60

export function resolveExecutionPresence(
  execution: Pick<
    ActiveExecutionSummary,
    'status' | 'lastActivityAt' | 'sessionLastSeenAt'
  > &
    Partial<
      Pick<ActiveExecutionSummary, 'leaseObservedAt' | 'lastServerActivityAt'>
    >,
  nowSeconds: number
): ExecutionPresence {
  const lastActivityAt = Math.max(
    execution.lastActivityAt,
    execution.sessionLastSeenAt ?? 0,
    execution.lastServerActivityAt ?? 0
  )
  const ageSeconds = Math.max(0, nowSeconds - lastActivityAt)
  const leaseFresh =
    execution.leaseObservedAt != null &&
    nowSeconds - execution.leaseObservedAt <= LIVE_EXECUTION_TTL_SECONDS
  const basis = leaseFresh ? 'lease' : lastActivityAt > 0 ? 'activity' : 'none'

  if (execution.status !== 'running') {
    return {
      state: 'offline',
      basis,
      lastActivityAt,
      ageSeconds,
      expiresAt: null,
    }
  }
  if (leaseFresh) {
    return {
      state: 'live',
      basis,
      lastActivityAt,
      ageSeconds,
      expiresAt: execution.leaseObservedAt! + LIVE_EXECUTION_TTL_SECONDS,
    }
  }
  if (ageSeconds <= RECENT_EXECUTION_TTL_SECONDS) {
    return {
      state: 'recent',
      basis,
      lastActivityAt,
      ageSeconds,
      expiresAt: null,
    }
  }
  if (ageSeconds <= IDLE_EXECUTION_TTL_SECONDS) {
    return { state: 'idle', basis, lastActivityAt, ageSeconds, expiresAt: null }
  }
  return { state: 'stale', basis, lastActivityAt, ageSeconds, expiresAt: null }
}

const PRESENCE_ORDER: Record<ExecutionPresence['state'], number> = {
  live: 0,
  recent: 1,
  idle: 2,
  stale: 3,
  offline: 4,
}

function decorateExecution(
  execution: ActiveExecutionSummary,
  nowSeconds: number
) {
  const sessionLastSeenAt = execution.sessionLastSeenAt ?? null
  return {
    ...execution,
    sessionLastSeenAt,
    presence: resolveExecutionPresence(
      { ...execution, sessionLastSeenAt },
      nowSeconds
    ),
  }
}

export function addExecutionPresence(
  item: ActiveDeliveryWork,
  nowSeconds: number
): ActiveDeliveryWork {
  const orchestrator = item.orchestrator
    ? decorateExecution(item.orchestrator, nowSeconds)
    : null
  const activeExecutions = item.activeExecutions.map((execution) =>
    decorateExecution(execution, nowSeconds)
  )
  const executions = [
    ...(orchestrator ? [orchestrator] : []),
    ...activeExecutions.filter(
      (execution) => execution.id !== orchestrator?.id
    ),
  ]
  const running = executions.filter(
    (execution) => execution.status === 'running'
  )
  const presence = [...running]
    .map((execution) => execution.presence!)
    .sort((a, b) => PRESENCE_ORDER[a.state] - PRESENCE_ORDER[b.state])[0]

  return {
    ...item,
    orchestrator,
    activeExecutions,
    presence: presence ?? {
      state: 'offline',
      lastActivityAt: null,
      ageSeconds: null,
      expiresAt: null,
    },
  }
}
