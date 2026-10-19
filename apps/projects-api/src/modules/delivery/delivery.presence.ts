import type {
  ActiveDeliveryWork,
  ActiveExecutionSummary,
  ExecutionPresence,
} from '@876/projects/contracts'
import {
  LIVE_EXECUTION_TTL_SECONDS,
  presenceFailureCodeSchema,
  deriveActivity,
} from '@876/projects/contracts'
import {
  computeExecutionDisplayState,
  nativeSessionStateSchema,
  observerHealthSchema,
} from '@876/projects/runtime/display-state'
import type { SerializedRuntimeProjection } from '../runtime/index.js'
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
    execution.leaseObservedAt <= nowSeconds &&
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

export type DisplayStateScopeContext = {
  paused: boolean
  runtimeProjections?: Map<string, SerializedRuntimeProjection>
}

function decorateExecution(
  execution: ActiveExecutionSummary,
  nowSeconds: number,
  item: ActiveDeliveryWork,
  scope: DisplayStateScopeContext
) {
  const sessionLastSeenAt = execution.sessionLastSeenAt ?? null
  const presence = resolveExecutionPresence(
    { ...execution, sessionLastSeenAt },
    nowSeconds
  )
  const failureCode = presenceFailureCodeSchema.safeParse(
    execution.presenceFailure?.code
  )
  // Runtime-plane evidence feeds the same central function; without a
  // projection row the legacy bridge applies unchanged.
  const projection = scope.runtimeProjections?.get(execution.id)
  const observerHealth = observerHealthSchema.safeParse(
    projection?.observerHealth
  )
  const nativeSessionState = nativeSessionStateSchema.safeParse(
    projection?.nativeSessionState
  )
  const displayState = computeExecutionDisplayState({
    now: nowSeconds,
    executionStatus: execution.status,
    runStatus: item.run?.status ?? null,
    blocked: item.blocked,
    paused: scope.paused,
    declaredWaitUntil: item.run?.declaredWait?.expectedUntil ?? null,
    leaseLive: presence.state === 'live',
    leaseObservedAt: execution.leaseObservedAt ?? null,
    leaseExpiresAt: presence.expiresAt,
    lastActivityAt: presence.lastActivityAt,
    sessionActive: execution.sessionStatus === 'active',
    sessionExists: execution.harnessSessionId != null,
    presenceFailure:
      failureCode.success && execution.presenceFailure != null
        ? { code: failureCode.data, at: execution.presenceFailure.at }
        : null,
    runStartedAt: execution.startedAt ?? item.run?.startedAt ?? null,
    verificationAt: item.verification?.activityAt ?? null,
    approvalRequestedAt: projection?.approvalRequestedAt ?? null,
    approvalDecidedAt: projection?.approvalDecidedAt ?? null,
    quotaExhaustedAt: projection?.quotaExhaustedAt ?? null,
    openTurnStartedAt: projection?.openTurnStartedAt ?? null,
    lastRuntimeEventAt: projection?.lastRuntimeEventAt ?? null,
    observerHealth: observerHealth.success ? observerHealth.data : null,
    nativeSessionState: nativeSessionState.success
      ? nativeSessionState.data
      : null,
  })
  return {
    ...execution,
    sessionLastSeenAt,
    presence,
    displayState,
    currentActivity:
      projection?.currentActivity != null &&
      projection.currentActivityAt != null
        ? {
            activity: projection.currentActivity,
            at: projection.currentActivityAt,
          }
        : null,
    runtimeCoverage: projection?.coverage?.ratio ?? null,
  }
}

export function addExecutionPresence(
  item: ActiveDeliveryWork,
  nowSeconds: number,
  scope: DisplayStateScopeContext = { paused: false }
): ActiveDeliveryWork {
  const orchestrator = item.orchestrator
    ? decorateExecution(item.orchestrator, nowSeconds, item, scope)
    : null
  const activeExecutions = item.activeExecutions.map((execution) =>
    decorateExecution(execution, nowSeconds, item, scope)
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
  const task = item.taskPreview?.current.find(
    (task) => task.headlineEligible !== false
  )
  const activeStep =
    item.currentStep?.status === 'running' ? item.currentStep : null
  const activity = deriveActivity({
    github: {
      checksPending: item.verification.githubChecksPending,
      checksFailed: item.verification.githubChecksFailed,
    },
    activeStepKind: activeStep?.kind,
    activeStepTitle: activeStep?.title,
    activeTaskActiveForm: task?.activeForm ?? task?.title,
    activeTaskClass: task?.taskClass,
    startupFallback:
      running.length > 0 && !activeStep && !task && !item.blocked,
    runStatus: item.run?.status,
  })
  const sessionActivity =
    !item.run && item.harnessSession?.admittedAt != null
      ? item.harnessSession.activity
      : null

  return {
    ...item,
    runtimeState:
      executions.find((execution) => execution.displayState)?.displayState
        ?.state ??
      (!item.run && item.harnessSession?.admittedAt != null
        ? nowSeconds - item.harnessSession.admittedAt < 60
          ? 'starting'
          : 'telemetry-degraded'
        : 'idle'),
    activity: sessionActivity
      ? {
          pill: sessionActivity,
          detail: null,
          github: false,
          source: 'startup',
        }
      : {
          ...activity,
          source: activity.github
            ? 'github'
            : activeStep?.kind
              ? 'step'
              : task
                ? 'task'
                : activity.pill === 'Getting ready'
                  ? 'startup'
                  : 'run',
        },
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
