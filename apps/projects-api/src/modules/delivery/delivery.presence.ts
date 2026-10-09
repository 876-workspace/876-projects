import type {
  ActiveDeliveryWork,
  ActiveExecutionSummary,
  ExecutionPresence,
} from '@876/projects/contracts'

export const LIVE_EXECUTION_TTL_SECONDS = 60
const RECENT_EXECUTION_TTL_SECONDS = 2 * 60
const IDLE_EXECUTION_TTL_SECONDS = 15 * 60

export function resolveExecutionPresence(
  execution: Pick<ActiveExecutionSummary, 'status' | 'lastActivityAt' | 'sessionLastSeenAt'>,
  nowSeconds: number
): ExecutionPresence {
  const lastActivityAt = Math.max(
    execution.lastActivityAt,
    execution.sessionLastSeenAt ?? 0
  )
  const ageSeconds = Math.max(0, nowSeconds - lastActivityAt)

  if (execution.status !== 'running') {
    return { state: 'offline', lastActivityAt, ageSeconds, expiresAt: null }
  }
  if (ageSeconds <= LIVE_EXECUTION_TTL_SECONDS) {
    return {
      state: 'live',
      lastActivityAt,
      ageSeconds,
      expiresAt: lastActivityAt + LIVE_EXECUTION_TTL_SECONDS,
    }
  }
  if (ageSeconds <= RECENT_EXECUTION_TTL_SECONDS) {
    return { state: 'recent', lastActivityAt, ageSeconds, expiresAt: null }
  }
  if (ageSeconds <= IDLE_EXECUTION_TTL_SECONDS) {
    return { state: 'idle', lastActivityAt, ageSeconds, expiresAt: null }
  }
  return { state: 'stale', lastActivityAt, ageSeconds, expiresAt: null }
}

const PRESENCE_ORDER: Record<ExecutionPresence['state'], number> = {
  live: 0,
  recent: 1,
  idle: 2,
  stale: 3,
  offline: 4,
}

function decorateExecution(execution: ActiveExecutionSummary, nowSeconds: number) {
  const sessionLastSeenAt = execution.sessionLastSeenAt ?? null
  return {
    ...execution,
    sessionLastSeenAt,
    presence: resolveExecutionPresence({ ...execution, sessionLastSeenAt }, nowSeconds),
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
    ...activeExecutions.filter((execution) => execution.id !== orchestrator?.id),
  ]
  const running = executions.filter((execution) => execution.status === 'running')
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
