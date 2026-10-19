import { describe, expect, it } from 'vitest'
import {
  DEFAULT_DISPLAY_STATE_POLICY,
  computeExecutionDisplayState,
  type DisplayStateEvidence,
  type DisplayStatePolicy,
  type ExecutionDisplayState,
} from './display-state'

const NOW = 1_000_000

function evidence(
  overrides: Partial<DisplayStateEvidence> = {}
): DisplayStateEvidence {
  return {
    now: NOW,
    executionStatus: 'running',
    runStatus: 'implementing',
    blocked: false,
    paused: false,
    declaredWaitUntil: null,
    leaseLive: false,
    leaseObservedAt: null,
    leaseExpiresAt: null,
    lastActivityAt: NOW - 60,
    sessionActive: true,
    sessionExists: true,
    presenceFailure: null,
    runStartedAt: NOW - 3600,
    verificationAt: null,
    ...overrides,
  }
}

function policy(overrides: Partial<DisplayStatePolicy> = {}) {
  return { ...DEFAULT_DISPLAY_STATE_POLICY, ...overrides }
}

const TERMINAL: ExecutionDisplayState[] = ['completed', 'failed', 'canceled']

type Case = [
  name: string,
  evidence: DisplayStateEvidence,
  policy: DisplayStatePolicy,
  state: ExecutionDisplayState,
  reason: string,
]

const cases: Case[] = [
  [
    'resolved approval clears needs approval',
    evidence({
      leaseLive: true,
      approvalRequestedAt: NOW - 30,
      approvalDecidedAt: NOW - 20,
    }),
    policy(),
    'working',
    'lease-live',
  ],
  [
    'new approval after a decision needs approval',
    evidence({ approvalRequestedAt: NOW - 10, approvalDecidedAt: NOW - 20 }),
    policy(),
    'needs-approval',
    'approval-requested',
  ],
  [
    'completed beats live telemetry',
    evidence({
      executionStatus: 'completed',
      leaseLive: true,
      leaseObservedAt: NOW - 10,
    }),
    policy(),
    'completed',
    'execution-completed',
  ],
  [
    'failed beats queued runtime proof',
    evidence({ executionStatus: 'failed', leaseLive: true }),
    policy(),
    'failed',
    'execution-failed',
  ],
  [
    'canceled is terminal',
    evidence({ executionStatus: 'canceled' }),
    policy(),
    'canceled',
    'execution-canceled',
  ],
  [
    'killed maps to failed',
    evidence({ executionStatus: 'killed' }),
    policy(),
    'failed',
    'execution-killed',
  ],
  [
    'blocked beats a live lease',
    evidence({ blocked: true, leaseLive: true, leaseObservedAt: NOW - 10 }),
    policy(),
    'blocked',
    'blocked',
  ],
  [
    'paused beats runtime activity',
    evidence({ paused: true, leaseLive: true }),
    policy(),
    'paused',
    'paused',
  ],
  [
    'fresh approval beats working',
    evidence({
      leaseLive: true,
      leaseObservedAt: NOW - 10,
      approvalRequestedAt: NOW - 30,
    }),
    policy(),
    'needs-approval',
    'approval-requested',
  ],
  [
    'stale approval is ignored',
    evidence({
      leaseLive: true,
      leaseObservedAt: NOW - 10,
      approvalRequestedAt: NOW - 3600,
    }),
    policy(),
    'working',
    'lease-live',
  ],
  [
    'execution quota beats quiet',
    evidence({
      executionStatus: 'quota-exhausted',
      lastActivityAt: NOW - 3600,
    }),
    policy(),
    'quota-exhausted',
    'execution-quota-exhausted',
  ],
  [
    'fresh quota event beats quiet',
    evidence({ quotaExhaustedAt: NOW - 30 }),
    policy(),
    'quota-exhausted',
    'quota-exhausted',
  ],
  [
    'verifying needs semantic state plus runtime',
    evidence({
      runStatus: 'verifying',
      leaseLive: true,
      leaseObservedAt: NOW - 10,
    }),
    policy(),
    'verifying',
    'verifying-active',
  ],
  [
    'verifying without runtime signs is quiet',
    evidence({ runStatus: 'verifying' }),
    policy(),
    'quiet',
    'quiet',
  ],
  [
    'live lease is working until telemetry exists',
    evidence({ leaseLive: true, leaseObservedAt: NOW - 10 }),
    policy(),
    'working',
    'lease-live',
  ],
  [
    'runtime events prove working without a lease',
    evidence({ observerHealth: 'healthy', lastRuntimeEventAt: NOW - 20 }),
    policy(),
    'working',
    'runtime-active',
  ],
  [
    'healthy observer without proof is quiet',
    evidence({ observerHealth: 'healthy' }),
    policy(),
    'quiet',
    'quiet',
  ],
  [
    'a blind observer cannot manufacture working',
    evidence({
      leaseLive: true,
      leaseObservedAt: NOW - 10,
      observerHealth: 'blind',
    }),
    policy(),
    'telemetry-blind',
    'observer-blind',
  ],
  [
    'explicit native idle is idle, not complete',
    evidence({ nativeSessionState: 'idle' }),
    policy(),
    'idle',
    'native-idle',
  ],
  [
    'awaiting input is idle',
    evidence({ nativeSessionState: 'awaiting-input' }),
    policy(),
    'idle',
    'native-awaiting-input',
  ],
  [
    'active session without proof is quiet',
    evidence({}),
    policy(),
    'quiet',
    'quiet',
  ],
  [
    'queued is quiet',
    evidence({
      executionStatus: 'queued',
      sessionExists: false,
      sessionActive: false,
      lastActivityAt: null,
    }),
    policy(),
    'quiet',
    'execution-queued',
  ],
  [
    'declared wait beats lost',
    evidence({ lastActivityAt: NOW - 7200, declaredWaitUntil: NOW + 600 }),
    policy(),
    'quiet',
    'declared-wait',
  ],
  [
    'expired waits do not explain silence',
    evidence({ lastActivityAt: NOW - 7200, declaredWaitUntil: NOW - 10 }),
    policy(),
    'telemetry-lost',
    'telemetry-lost',
  ],
  [
    'fresh adapter failure is degraded',
    evidence({ presenceFailure: { code: 'capability', at: NOW - 60 } }),
    policy(),
    'telemetry-degraded',
    'presence-failure-capability',
  ],
  [
    'stale failures are ignored',
    evidence({ presenceFailure: { code: 'capability', at: NOW - 7200 } }),
    policy(),
    'quiet',
    'quiet',
  ],
  [
    'degraded observer is degraded',
    evidence({ observerHealth: 'degraded' }),
    policy(),
    'telemetry-degraded',
    'observer-degraded',
  ],
  [
    'ended session with open run is lost',
    evidence({ sessionActive: false }),
    policy(),
    'telemetry-lost',
    'session-ended',
  ],
  [
    'aged signal is lost',
    evidence({ lastActivityAt: NOW - 3600 }),
    policy(),
    'telemetry-lost',
    'telemetry-lost',
  ],
  [
    'lost beyond the horizon is unconfirmed-abandoned',
    evidence({ lastActivityAt: NOW - 90000 }),
    policy({ tAbandon: 86400 }),
    'unconfirmed-abandoned',
    'unconfirmed-abandoned',
  ],
  [
    'abandonment stays off until the horizon is measured',
    evidence({ lastActivityAt: NOW - 900000 }),
    policy(),
    'telemetry-lost',
    'telemetry-lost',
  ],
  [
    'open turn within ceiling is working',
    evidence({ observerHealth: 'healthy', openTurnStartedAt: NOW - 120 }),
    policy({ turnCeiling: 1800 }),
    'working',
    'runtime-active',
  ],
  [
    'open turn beyond ceiling proves nothing',
    evidence({ observerHealth: 'healthy', openTurnStartedAt: NOW - 3600 }),
    policy({ turnCeiling: 1800 }),
    'quiet',
    'quiet',
  ],
  [
    'open turn without a measured ceiling proves nothing',
    evidence({ observerHealth: 'healthy', openTurnStartedAt: NOW - 60 }),
    policy(),
    'quiet',
    'quiet',
  ],
  [
    'missing session with fresh activity waits quietly',
    evidence({ sessionExists: false, sessionActive: false }),
    policy(),
    'quiet',
    'awaiting-session',
  ],
  [
    'aging active signal stays quiet-stale before lost',
    evidence({ lastActivityAt: NOW - 1500 }),
    policy(),
    'quiet',
    'quiet-stale',
  ],
  [
    'starting observer derives a starting presentation',
    evidence({
      observerHealth: 'starting',
      lastActivityAt: null,
      runStartedAt: NOW - 5,
    }),
    policy(),
    'starting',
    'session-starting',
  ],
  [
    'starting native session derives a starting presentation',
    evidence({
      nativeSessionState: 'starting',
      lastActivityAt: null,
      runStartedAt: NOW - 5,
    }),
    policy(),
    'starting',
    'session-starting',
  ],
  [
    'fresh runtime proof beats the starting presentation',
    evidence({
      observerHealth: 'starting',
      lastRuntimeEventAt: NOW - 10,
      lastActivityAt: NOW - 10,
    }),
    policy(),
    'working',
    'runtime-active',
  ],
]

describe('computeExecutionDisplayState', () => {
  it('preserves interruption as a known terminal outcome', () => {
    expect(
      computeExecutionDisplayState(
        evidence({ executionStatus: 'interrupted' }),
        policy()
      )
    ).toMatchObject({
      state: 'interrupted',
      reasonCode: 'execution-interrupted',
    })
  })
  it.each(cases)('%s', (_name, input, policyOverride, state, reason) => {
    const result = computeExecutionDisplayState(input, policyOverride)
    expect(result.state).toBe(state)
    expect(result.reasonCode).toBe(reason)
    expect(result.evidence.length).toBeGreaterThan(0)
  })

  it('never transitions telemetry states to completed or failed', () => {
    const telemetryOnly: Partial<DisplayStateEvidence>[] = [
      { lastActivityAt: NOW - 100000 },
      { observerHealth: 'blind' },
      { observerHealth: 'degraded' },
      { observerHealth: 'lost' },
      { sessionActive: false },
      { presenceFailure: { code: 'lease-owned', at: NOW - 30 } },
      { sessionExists: false, sessionActive: false, lastActivityAt: null },
    ]
    for (const overrides of telemetryOnly) {
      const result = computeExecutionDisplayState(
        evidence(overrides),
        policy({ tAbandon: 3600 })
      )
      expect(TERMINAL).not.toContain(result.state)
    }
  })

  it('idle is never completion', () => {
    const result = computeExecutionDisplayState(
      evidence({ nativeSessionState: 'idle' })
    )
    expect(result.state).toBe('idle')
    expect(TERMINAL).not.toContain(result.state)
  })
})
