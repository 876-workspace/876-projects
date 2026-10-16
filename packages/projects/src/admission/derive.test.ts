import { describe, expect, it } from 'vitest'
import { deriveAdmission, type AdmissionFacts } from './derive'

const NOW = 1_792_123_456

function facts(overrides: Partial<AdmissionFacts> = {}): AdmissionFacts {
  return {
    executionStatus: 'running',
    bindingMismatch: null,
    observerAttached: true,
    observerHeartbeatAt: NOW - 5,
    observerIncarnationRetired: false,
    legacyLeaseLive: false,
    guardProven: false,
    guardBypassDetected: false,
    enforcementLevel: 'L1',
    harnessVersionCertified: false,
    processAlive: null,
    credentialsUsable: null,
    hookState: null,
    ...overrides,
  }
}

describe('deriveAdmission', () => {
  it('admits a healthy observed execution at L1 while its version is uncertified', () => {
    expect(deriveAdmission(facts(), NOW)).toEqual({
      state: 'admitted',
      reasonCode: 'harness-version-uncertified',
      level: 'L1',
    })
  })

  it('admits without a reason once the exact version is certified', () => {
    expect(
      deriveAdmission(
        facts({
          harnessVersionCertified: true,
          enforcementLevel: 'L2',
          guardProven: true,
        }),
        NOW
      )
    ).toEqual({ state: 'admitted', reasonCode: null, level: 'L2' })
  })

  it('admits a legacy lease-covered execution at L1 without an observer row', () => {
    expect(
      deriveAdmission(
        facts({ observerAttached: false, legacyLeaseLive: true }),
        NOW
      )
    ).toEqual({
      state: 'admitted',
      reasonCode: 'harness-version-uncertified',
      level: 'L1',
    })
  })

  it('returns pending for queued executions before anything is expected', () => {
    expect(
      deriveAdmission(
        facts({
          executionStatus: 'queued',
          observerAttached: false,
          observerHeartbeatAt: null,
        }),
        NOW
      )
    ).toEqual({ state: 'pending', reasonCode: null, level: 'L1' })
  })

  it('returns terminal for finished executions without a reason', () => {
    expect(
      deriveAdmission(facts({ executionStatus: 'terminal' }), NOW)
    ).toEqual({ state: 'terminal', reasonCode: null, level: 'L1' })
  })

  it('returns no_signal when the supervised process is gone', () => {
    expect(deriveAdmission(facts({ processAlive: false }), NOW)).toEqual({
      state: 'no_signal',
      reasonCode: 'external-runtime-unavailable',
      level: 'L1',
    })
  })

  it('requires repair when no observer is attached and no lease covers the run', () => {
    expect(
      deriveAdmission(
        facts({ observerAttached: false, observerHeartbeatAt: null }),
        NOW
      )
    ).toEqual({
      state: 'repair_required',
      reasonCode: 'observer-not-attached',
      level: 'L1',
    })
  })

  it('requires repair when the observer heartbeat lapses past its TTL', () => {
    expect(
      deriveAdmission(facts({ observerHeartbeatAt: NOW - 21 }), NOW)
    ).toEqual({
      state: 'repair_required',
      reasonCode: 'observer-degraded',
      level: 'L1',
    })
  })

  it('treats a missing heartbeat as degraded once an observer is attached', () => {
    expect(deriveAdmission(facts({ observerHeartbeatAt: null }), NOW)).toEqual({
      state: 'repair_required',
      reasonCode: 'observer-degraded',
      level: 'L1',
    })
  })

  it('requires repair for binding mismatches, never pending', () => {
    for (const bindingMismatch of [
      'native-session-mismatch',
      'execution-session-mismatch',
    ] as const) {
      expect(
        deriveAdmission(
          facts({ executionStatus: 'queued', bindingMismatch }),
          NOW
        )
      ).toEqual({
        state: 'repair_required',
        reasonCode: bindingMismatch,
        level: 'L1',
      })
    }
  })

  it('requires repair when the observer incarnation retired', () => {
    expect(
      deriveAdmission(facts({ observerIncarnationRetired: true }), NOW)
    ).toEqual({
      state: 'repair_required',
      reasonCode: 'observer-incarnation-retired',
      level: 'L1',
    })
  })

  it('requires repair when reconciliation found an unguarded mutation', () => {
    expect(deriveAdmission(facts({ guardBypassDetected: true }), NOW)).toEqual({
      state: 'repair_required',
      reasonCode: 'guard-bypass-detected',
      level: 'L1',
    })
  })

  it('requires repair when an L2 guard is unproven', () => {
    expect(
      deriveAdmission(
        facts({ enforcementLevel: 'L2', harnessVersionCertified: true }),
        NOW
      )
    ).toEqual({
      state: 'repair_required',
      reasonCode: 'guard-unproven',
      level: 'L2',
    })
  })

  it('does not require a proven guard at L1', () => {
    expect(deriveAdmission(facts(), NOW).state).toBe('admitted')
  })

  it('blocks on external prerequisites with exact reason codes', () => {
    expect(deriveAdmission(facts({ credentialsUsable: false }), NOW)).toEqual({
      state: 'blocked_external',
      reasonCode: 'credentials-unavailable',
      level: 'L1',
    })
    expect(deriveAdmission(facts({ hookState: 'untrusted' }), NOW)).toEqual({
      state: 'blocked_external',
      reasonCode: 'hook-untrusted',
      level: 'L1',
    })
    expect(deriveAdmission(facts({ hookState: 'disabled' }), NOW)).toEqual({
      state: 'blocked_external',
      reasonCode: 'hook-disabled',
      level: 'L1',
    })
  })

  it('prefers terminal over no_signal when a gone process ended cleanly', () => {
    expect(
      deriveAdmission(
        facts({ executionStatus: 'terminal', processAlive: false }),
        NOW
      ).state
    ).toBe('terminal')
  })

  it('prefers bypass over degradation when both are present', () => {
    expect(
      deriveAdmission(
        facts({ guardBypassDetected: true, observerHeartbeatAt: NOW - 60 }),
        NOW
      ).reasonCode
    ).toBe('guard-bypass-detected')
  })

  it('never depends on model activity, only on observer liveness and binding', () => {
    // A long think / idle / build changes no fact: same inputs, same verdict.
    const healthy = facts()
    expect(deriveAdmission(healthy, NOW).state).toBe('admitted')
    // Twenty minutes later, model still thinking, observer still beating.
    expect(
      deriveAdmission(
        { ...healthy, observerHeartbeatAt: NOW + 1200 - 5 },
        NOW + 1200
      ).state
    ).toBe('admitted')
  })
})
