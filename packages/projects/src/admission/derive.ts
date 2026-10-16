import type {
  AdmissionReasonCode,
  AdmissionState,
  EnforcementLevel,
} from './codes'

/**
 * Evaluated facts for one read-time admission verdict (§4.1). The server
 * resolver proves each fact from session/execution/observer/lease rows; the
 * broker proves its own from local supervision. Unknown means unknown: a
 * null process/credential/hook fact skips its row instead of guessing.
 */
export type AdmissionFacts = {
  /** queued = not yet running; terminal = completed/failed/canceled/etc. */
  executionStatus: 'queued' | 'running' | 'terminal'
  /** Exact organization/Project/Run/Execution/HarnessSession/native chain. */
  bindingMismatch:
    'native-session-mismatch' | 'execution-session-mismatch' | null
  /** A live (unended) binding to an observer instance exists. */
  observerAttached: boolean
  /** Last observer heartbeat, unix seconds; null when never received. */
  observerHeartbeatAt: number | null
  /** Binding ended or incarnation superseded while the execution runs. */
  observerIncarnationRetired: boolean
  /**
   * 0B transition: a v1 presence lease covers this execution without a v2
   * observer row. Admits at L1 (observed via lease) until the Phase 3
   * migration puts every managed execution under a supervised observer.
   */
  legacyLeaseLive: boolean
  /** Guard proved in-loop by canary (Phase 1; false until then). */
  guardProven: boolean
  /** Reconciliation found a mutating tool call without a guard decision. */
  guardBypassDetected: boolean
  /** Certified level for this exact harness/version (0B: always L1). */
  enforcementLevel: EnforcementLevel
  /** False until the conformance suite certifies the exact version. */
  harnessVersionCertified: boolean
  /** Launcher-supervised harness process; null = unknown (0B). */
  processAlive: boolean | null
  /** Observer credentials usable; null = unknown. */
  credentialsUsable: boolean | null
  /** Guard hook trust state; null = unknown. */
  hookState: 'ok' | 'untrusted' | 'disabled' | null
}

export type AdmissionPolicy = {
  /** Observer liveness TTL (§4.3 start value). */
  observerTtlSec: number
}

export const DEFAULT_ADMISSION_POLICY: AdmissionPolicy = {
  observerTtlSec: 20,
}

export type AdmissionVerdict = {
  state: AdmissionState
  reasonCode: AdmissionReasonCode | null
  level: EnforcementLevel
}

/**
 * The one answer to "may this exact Execution perform managed substantive
 * work now?" Pure and read-time: same facts plus same clock always give the
 * same verdict. Row order is precedence (§4.2): lifecycle truth first,
 * detected bypass next, binding integrity before liveness, liveness before
 * external prerequisites, certification last.
 */
export function deriveAdmission(
  facts: AdmissionFacts,
  nowSec: number,
  policy: AdmissionPolicy = DEFAULT_ADMISSION_POLICY
): AdmissionVerdict {
  if (facts.executionStatus === 'terminal')
    return {
      state: 'terminal',
      reasonCode: null,
      level: facts.enforcementLevel,
    }
  if (facts.processAlive === false)
    return {
      state: 'no_signal',
      reasonCode: 'external-runtime-unavailable',
      level: facts.enforcementLevel,
    }
  if (facts.guardBypassDetected)
    return {
      state: 'repair_required',
      reasonCode: 'guard-bypass-detected',
      level: facts.enforcementLevel,
    }
  if (facts.bindingMismatch !== null)
    return {
      state: 'repair_required',
      reasonCode: facts.bindingMismatch,
      level: facts.enforcementLevel,
    }
  if (facts.observerIncarnationRetired)
    return {
      state: 'repair_required',
      reasonCode: 'observer-incarnation-retired',
      level: facts.enforcementLevel,
    }
  if (facts.executionStatus === 'queued')
    return { state: 'pending', reasonCode: null, level: facts.enforcementLevel }
  if (!facts.observerAttached && !facts.legacyLeaseLive)
    return {
      state: 'repair_required',
      reasonCode: 'observer-not-attached',
      level: facts.enforcementLevel,
    }
  if (
    facts.observerAttached &&
    (facts.observerHeartbeatAt === null ||
      nowSec - facts.observerHeartbeatAt > policy.observerTtlSec)
  )
    return {
      state: 'repair_required',
      reasonCode: 'observer-degraded',
      level: facts.enforcementLevel,
    }
  if (
    (facts.enforcementLevel === 'L2' || facts.enforcementLevel === 'L3') &&
    !facts.guardProven
  )
    return {
      state: 'repair_required',
      reasonCode: 'guard-unproven',
      level: facts.enforcementLevel,
    }
  if (facts.credentialsUsable === false)
    return {
      state: 'blocked_external',
      reasonCode: 'credentials-unavailable',
      level: facts.enforcementLevel,
    }
  if (facts.hookState === 'untrusted' || facts.hookState === 'disabled')
    return {
      state: 'blocked_external',
      reasonCode:
        facts.hookState === 'untrusted' ? 'hook-untrusted' : 'hook-disabled',
      level: facts.enforcementLevel,
    }
  if (!facts.harnessVersionCertified)
    return {
      state: 'admitted',
      reasonCode: 'harness-version-uncertified',
      level: facts.enforcementLevel === 'L0' ? 'L0' : 'L1',
    }
  return {
    state: 'admitted',
    reasonCode: null,
    level: facts.enforcementLevel,
  }
}
