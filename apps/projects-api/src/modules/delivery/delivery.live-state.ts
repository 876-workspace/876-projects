import type { LiveDeliveryState } from '@876/projects/contracts'

export const HANDOFF_GRACE_SECONDS = 5 * 60
export const HOME_VISIBILITY_HORIZON_SECONDS = 5 * 3600
// Recently completed/failed runs stay visible for five hours so finished
// work remains findable without lingering in actionable views.
export const TERMINAL_RECENT_GRACE_SECONDS = 5 * 3600
export const COMPLETED_GRACE_SECONDS = TERMINAL_RECENT_GRACE_SECONDS
export const FAILED_GRACE_SECONDS = TERMINAL_RECENT_GRACE_SECONDS
export const DECLARED_WAIT_MAX_SECONDS = 4 * 60 * 60
export const QUIET_HINT_AFTER_SECONDS = 20 * 60

export interface LiveStateEvidence {
  now: number
  liveAgents: number
  nonterminal: boolean
  lastActivityAt: number | null
  verifying?: boolean
  verificationAt?: number | null
  rootLeaseLive?: boolean
  lastChildFinishedAt?: number | null
  nextReady?: boolean
  blocked?: boolean
  paused?: boolean
  completedAt?: number | null
  failedAt?: number | null
  declaredWait?: { reason: string; expectedUntil: number } | null
}

/** Read-time classification only. Expired evidence never changes delivery truth. */
export function classifyLiveDelivery(input: LiveStateEvidence): {
  state: LiveDeliveryState
  reason: string
  homeVisible: boolean
  attentionVisible: boolean
} {
  const age = (at: number | null | undefined) =>
    at == null ? Infinity : Math.max(0, input.now - at)
  const result = (
    state: LiveDeliveryState,
    reason: string,
    homeVisible = true
  ) => ({
    state,
    reason,
    homeVisible,
    attentionVisible: state === 'needs-attention' && input.nonterminal,
  })
  if (input.nonterminal && input.liveAgents > 0) {
    if (input.verifying || age(input.verificationAt) <= HANDOFF_GRACE_SECONDS)
      return result('verifying', 'Verification has a fresh execution lease')
    return result('live', 'Execution lease is being observed')
  }
  if (
    input.nonterminal &&
    input.nextReady &&
    (input.rootLeaseLive ||
      age(input.lastChildFinishedAt) <= HANDOFF_GRACE_SECONDS)
  )
    return result('handoff', 'Next delivery work is ready')
  if (
    input.nonterminal &&
    input.declaredWait &&
    input.declaredWait.expectedUntil > input.now &&
    input.declaredWait.expectedUntil <= input.now + DECLARED_WAIT_MAX_SECONDS
  )
    return result('waiting', input.declaredWait.reason)
  if (
    input.nonterminal &&
    age(input.lastActivityAt) <= HOME_VISIBILITY_HORIZON_SECONDS
  ) {
    if (input.blocked)
      return result('blocked', 'Delivery is explicitly blocked')
    if (input.paused) return result('paused', 'Delivery is explicitly paused')
    return result('waiting', 'Recent delivery activity; presence unconfirmed')
  }
  if (
    !input.nonterminal &&
    age(input.completedAt) <= COMPLETED_GRACE_SECONDS &&
    (input.failedAt == null || (input.completedAt ?? 0) >= input.failedAt)
  )
    return result('completed-recently', 'Delivery completed recently')
  if (!input.nonterminal && age(input.failedAt) <= FAILED_GRACE_SECONDS)
    return result('failed-recently', 'Delivery reported failure')
  return result(
    'needs-attention',
    input.nonterminal
      ? 'No fresh execution or delivery evidence'
      : 'Terminal delivery is outside its visibility grace',
    false
  )
}
