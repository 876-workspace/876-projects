import { z } from 'zod'
import type {
  ExecutionStatus,
  PresenceFailureCode,
  RunStatus,
} from '../delivery-enums'

/**
 * Central Live display-state vocabulary (P12). One pure function,
 * computed on the server; web, API, MCP and mobile consume the same
 * displayState, reasonCode and evidence. No telemetry state may
 * implicitly complete or fail a Projects Run.
 */
export const executionDisplayStateSchema = z.enum([
  'completed',
  'failed',
  'canceled',
  'interrupted',
  'blocked',
  'paused',
  'needs-approval',
  'quota-exhausted',
  'verifying',
  'working',
  'starting',
  'idle',
  'quiet',
  'telemetry-blind',
  'telemetry-degraded',
  'telemetry-lost',
  'unconfirmed-abandoned',
])
export type ExecutionDisplayState = z.infer<typeof executionDisplayStateSchema>

export const observerHealthSchema = z.enum([
  'starting',
  'healthy',
  'blind',
  'degraded',
  'lost',
  'stopped',
  'unsupported',
])
export type ObserverHealth = z.infer<typeof observerHealthSchema>

export const nativeSessionStateSchema = z.enum([
  'starting',
  'active',
  'awaiting-input',
  'idle',
  'ended',
  'unknown',
])
export type NativeSessionState = z.infer<typeof nativeSessionStateSchema>

export const displayStatePolicySchema = z.object({
  /** Freshness window for approvals, quota signals and verifying activity. */
  tActive: z.number().int().positive(),
  /** Recency window for quiet (session active, no live proof). */
  tQuiet: z.number().int().positive(),
  /** Blind-detection baseline window; null until measured from baselines. */
  tBlind: z.number().int().positive().nullable(),
  /** Signal-aging window beyond which telemetry is lost. */
  tLost: z.number().int().positive(),
  /** Abandonment horizon; null until measured from baselines. */
  tAbandon: z.number().int().positive().nullable(),
  /** Maximum open-turn age that may support working; null disables turns. */
  turnCeiling: z.number().int().positive().nullable(),
})
export type DisplayStatePolicy = z.infer<typeof displayStatePolicySchema>

export const DEFAULT_DISPLAY_STATE_POLICY: DisplayStatePolicy = {
  // Carries HANDOFF_GRACE_SECONDS (delivery scope handoff).
  tActive: 5 * 60,
  // Carries QUIET_HINT_AFTER_SECONDS (Live quiet hint).
  tQuiet: 20 * 60,
  // Measured in Phase 3+; presence-failure freshness falls back to tLost.
  tBlind: null,
  // Carries IDLE_EXECUTION_TTL_SECONDS (presence aging boundary).
  tLost: 30 * 60,
  // Measured from baselines; abandonment detection stays off until set.
  tAbandon: null,
  // Measured from baselines; open turns alone prove nothing until set.
  turnCeiling: null,
}

export type DisplayStateEvidence = {
  now: number
  executionStatus: ExecutionStatus
  runStatus: RunStatus | null
  blocked: boolean
  paused: boolean
  declaredWaitUntil: number | null
  leaseLive: boolean
  leaseObservedAt: number | null
  leaseExpiresAt: number | null
  /** Newest corroborating activity (session, execution, server). */
  lastActivityAt: number | null
  sessionActive: boolean
  sessionExists: boolean
  presenceFailure: { code: PresenceFailureCode; at: number } | null
  runStartedAt: number | null
  verificationAt: number | null
  /** v2 runtime plane (Phase 3+); absent until observers exist. */
  approvalRequestedAt?: number | null
  approvalDecidedAt?: number | null
  quotaExhaustedAt?: number | null
  openTurnStartedAt?: number | null
  lastRuntimeEventAt?: number | null
  observerHealth?: ObserverHealth | null
  nativeSessionState?: NativeSessionState | null
}

export const displayEvidenceSchema = z.object({
  kind: z.string(),
  at: z.number().nullable().optional(),
  detail: z.string().nullable().optional(),
})
export type DisplayEvidence = z.infer<typeof displayEvidenceSchema>

export const executionDisplayStateDetailSchema = z.object({
  state: executionDisplayStateSchema,
  reasonCode: z.string(),
  evidence: z.array(displayEvidenceSchema),
})
export type ExecutionDisplayStateDetail = z.infer<
  typeof executionDisplayStateDetailSchema
>

const TERMINAL_RUN_STATUSES: ReadonlySet<string> = new Set([
  'completed',
  'failed',
  'canceled',
])

const NEGATIVE_OBSERVER_HEALTH: ReadonlySet<string> = new Set([
  'blind',
  'degraded',
  'lost',
  'stopped',
  'unsupported',
])

function fresh(
  at: number | null | undefined,
  now: number,
  window: number
): boolean {
  return at != null && at <= now && now - at <= window
}

export function computeExecutionDisplayState(
  evidence: DisplayStateEvidence,
  policy: DisplayStatePolicy = DEFAULT_DISPLAY_STATE_POLICY
): ExecutionDisplayStateDetail {
  const {
    now,
    executionStatus,
    runStatus,
    blocked,
    paused,
    declaredWaitUntil,
    leaseLive,
    leaseObservedAt,
    lastActivityAt,
    sessionActive,
    sessionExists,
    presenceFailure,
    runStartedAt,
    verificationAt,
    approvalRequestedAt,
    approvalDecidedAt,
    quotaExhaustedAt,
    openTurnStartedAt,
    lastRuntimeEventAt,
    observerHealth,
    nativeSessionState,
  } = evidence

  // Activity age, falling back to run start so brand-new executions
  // degrade to quiet rather than lost when nothing is observed yet.
  const effectiveAge =
    lastActivityAt != null
      ? Math.max(0, now - lastActivityAt)
      : runStartedAt != null
        ? Math.max(0, now - runStartedAt)
        : 0
  const runNonterminal =
    runStatus == null || !TERMINAL_RUN_STATUSES.has(runStatus)
  // Observation-plane fields only: approval/quota requests must not flip
  // the legacy lease bridge by themselves.
  const hasTelemetry =
    observerHealth != null ||
    openTurnStartedAt != null ||
    lastRuntimeEventAt != null ||
    nativeSessionState != null
  const observerNegative =
    observerHealth != null && NEGATIVE_OBSERVER_HEALTH.has(observerHealth)
  const turnFresh =
    openTurnStartedAt != null &&
    policy.turnCeiling != null &&
    openTurnStartedAt <= now &&
    now - openTurnStartedAt <= policy.turnCeiling
  const runtimeEventFresh = fresh(lastRuntimeEventAt, now, policy.tActive)
  const failureFresh =
    presenceFailure != null &&
    fresh(presenceFailure.at, now, policy.tBlind ?? policy.tLost)

  const leaseEvidence: DisplayEvidence[] =
    leaseObservedAt != null ? [{ kind: 'lease', at: leaseObservedAt }] : []
  const activityEvidence: DisplayEvidence[] =
    lastActivityAt != null
      ? [{ kind: 'last-activity', at: lastActivityAt }]
      : []
  const sessionEvidence: DisplayEvidence[] = [
    {
      kind: 'session',
      detail: !sessionExists ? 'none' : sessionActive ? 'active' : 'ended',
    },
  ]
  const failureEvidence: DisplayEvidence[] =
    presenceFailure != null
      ? [
          {
            kind: 'presence-failure',
            at: presenceFailure.at,
            detail: presenceFailure.code,
          },
        ]
      : []

  const result = (
    state: ExecutionDisplayState,
    reasonCode: string,
    evidenceList: DisplayEvidence[]
  ): ExecutionDisplayStateDetail => ({
    state,
    reasonCode,
    evidence: evidenceList,
  })

  // 1. Canonical Projects terminal state.
  if (executionStatus === 'completed')
    return result('completed', 'execution-completed', [
      ...activityEvidence,
      ...sessionEvidence,
    ])
  if (executionStatus === 'failed')
    return result('failed', 'execution-failed', [
      ...activityEvidence,
      ...sessionEvidence,
    ])
  if (executionStatus === 'interrupted')
    return result('interrupted', 'execution-interrupted', [
      ...activityEvidence,
      ...sessionEvidence,
    ])
  if (executionStatus === 'canceled')
    return result('canceled', 'execution-canceled', [
      ...activityEvidence,
      ...sessionEvidence,
    ])
  if (executionStatus === 'killed')
    return result('failed', 'execution-killed', [
      ...activityEvidence,
      ...sessionEvidence,
    ])

  // 2. Canonical Projects blocked/paused state.
  if (blocked)
    return result('blocked', 'blocked', [
      ...activityEvidence,
      ...sessionEvidence,
    ])
  if (paused)
    return result('paused', 'paused', [...activityEvidence, ...sessionEvidence])

  // 3. Fresh native approval request.
  if (
    approvalRequestedAt != null &&
    (approvalDecidedAt == null || approvalDecidedAt < approvalRequestedAt) &&
    fresh(approvalRequestedAt, now, policy.tActive)
  )
    return result('needs-approval', 'approval-requested', [
      { kind: 'approval-requested', at: approvalRequestedAt },
      ...sessionEvidence,
    ])

  // 4. Explicit quota exhaustion; the Run stays nonterminal.
  if (executionStatus === 'quota-exhausted')
    return result('quota-exhausted', 'execution-quota-exhausted', [
      ...activityEvidence,
      ...sessionEvidence,
    ])
  if (quotaExhaustedAt != null && fresh(quotaExhaustedAt, now, policy.tActive))
    return result('quota-exhausted', 'quota-exhausted', [
      { kind: 'quota-exhausted', at: quotaExhaustedAt },
    ])

  // 5. Semantic verifying plus runtime signs.
  if (
    runStatus === 'verifying' &&
    (leaseLive ||
      turnFresh ||
      runtimeEventFresh ||
      fresh(verificationAt, now, policy.tActive))
  )
    return result('verifying', 'verifying-active', [
      ...leaseEvidence,
      ...activityEvidence,
      ...sessionEvidence,
    ])

  // 6. Working: observer-healthy runtime proof, or (until the runtime
  // plane exists) a live lease as the legacy bridge.
  if (!hasTelemetry && leaseLive)
    return result('working', 'lease-live', [
      ...leaseEvidence,
      ...activityEvidence,
    ])
  if (hasTelemetry && !observerNegative && (turnFresh || runtimeEventFresh))
    return result('working', 'runtime-active', [
      ...(openTurnStartedAt != null
        ? [{ kind: 'open-turn', at: openTurnStartedAt }]
        : []),
      ...(lastRuntimeEventAt != null
        ? [{ kind: 'runtime-event', at: lastRuntimeEventAt }]
        : []),
    ])

  // 6b. Starting: the observer/session is admitted but no active
  // runtime turn exists yet. This is a derived presentation of the
  // startup grace, never a persisted Run status.
  if (
    (observerHealth === 'starting' || nativeSessionState === 'starting') &&
    now - (runStartedAt ?? lastActivityAt ?? 0) <= 60
  )
    return result('starting', 'session-starting', [
      ...activityEvidence,
      ...sessionEvidence,
    ])

  // 7. Explicit native idle/awaiting-input.
  if (nativeSessionState === 'idle')
    return result('idle', 'native-idle', sessionEvidence)
  if (nativeSessionState === 'awaiting-input')
    return result('idle', 'native-awaiting-input', sessionEvidence)

  // 8. Quiet: active session with recent corroboration, but no live
  // proof. Known-negative observers and fresh adapter failures fall
  // through to telemetry states instead of hiding as quiet.
  if (executionStatus === 'queued')
    return result('quiet', 'execution-queued', [
      ...activityEvidence,
      ...sessionEvidence,
    ])
  // A declared wait (CI, human review) explains silence: it beats lost
  // and abandonment but never terminal or runtime states.
  if (declaredWaitUntil != null && declaredWaitUntil > now && runNonterminal)
    return result('quiet', 'declared-wait', [
      ...activityEvidence,
      ...sessionEvidence,
    ])
  if (!sessionExists && effectiveAge <= policy.tLost)
    return result('quiet', 'awaiting-session', activityEvidence)
  if (
    sessionActive &&
    effectiveAge <= policy.tQuiet &&
    !observerNegative &&
    !failureFresh
  )
    return result('quiet', 'quiet', [...activityEvidence, ...sessionEvidence])

  // 9. Blind/degraded observation.
  if (observerHealth === 'blind')
    return result('telemetry-blind', 'observer-blind', [
      ...activityEvidence,
      ...sessionEvidence,
    ])
  if (observerHealth === 'degraded')
    return result('telemetry-degraded', 'observer-degraded', [
      ...activityEvidence,
      ...sessionEvidence,
    ])
  if (failureFresh && !leaseLive)
    return result(
      'telemetry-degraded',
      `presence-failure-${presenceFailure!.code}`,
      [...failureEvidence, ...activityEvidence]
    )

  // 10-11. Lost, decaying to unconfirmed-abandoned beyond the horizon.
  // There is no edge from these states to completed or failed.
  const beyondAbandon =
    policy.tAbandon != null && effectiveAge > policy.tAbandon
  if (sessionExists && !sessionActive && !leaseLive && runNonterminal)
    return result(
      beyondAbandon ? 'unconfirmed-abandoned' : 'telemetry-lost',
      beyondAbandon ? 'unconfirmed-abandoned' : 'session-ended',
      [...sessionEvidence, ...activityEvidence]
    )
  if (effectiveAge > policy.tLost && runNonterminal)
    return result(
      beyondAbandon ? 'unconfirmed-abandoned' : 'telemetry-lost',
      beyondAbandon ? 'unconfirmed-abandoned' : 'telemetry-lost',
      [...activityEvidence, ...sessionEvidence]
    )

  // Gap band and unknown beginnings degrade to quiet, never terminal.
  if (sessionActive || !sessionExists)
    return result(
      'quiet',
      lastActivityAt == null ? 'no-activity-yet' : 'quiet-stale',
      [...activityEvidence, ...sessionEvidence]
    )
  return result('telemetry-lost', 'signal-aged', [
    ...activityEvidence,
    ...sessionEvidence,
  ])
}
