// Tracking-policy snapshots and effective-policy resolution live here (not
// in delivery.completion.ts) so serializers and services can share them
// without an import cycle. A snapshot freezes what Projects expected for
// healthy tracking when the Run was created; it never gates termination.
import {
  trackingPolicySnapshotSchema,
  type TrackingPolicySnapshot,
} from '@876/projects/contracts'
import { DEVELOPMENT_POLICY_DEFAULTS } from './delivery.policy-defaults.js'

export type TrackingPolicyLike = {
  closePolicy?: string
  trackingMode: string
  planPolicy: string
  reportPolicy: string
  verificationPolicy?: string
  docsImpactPolicy?: string
  docsEnforcementPolicy?: string
  reconciliationPolicy?: string
  developmentLinkPolicy?: string
}

export type TrackingPolicySnapshotLike = TrackingPolicySnapshot

function snapshotFromPolicy(
  policy?: Partial<TrackingPolicyLike> | null
): TrackingPolicySnapshotLike {
  return trackingPolicySnapshotSchema.parse({
    trackingMode:
      policy?.trackingMode ?? DEVELOPMENT_POLICY_DEFAULTS.trackingMode,
    planPolicy: policy?.planPolicy ?? DEVELOPMENT_POLICY_DEFAULTS.planPolicy,
    reportPolicy:
      policy?.reportPolicy ?? DEVELOPMENT_POLICY_DEFAULTS.reportPolicy,
    verificationPolicy:
      policy?.verificationPolicy ??
      DEVELOPMENT_POLICY_DEFAULTS.verificationPolicy,
    docsImpactPolicy:
      policy?.docsImpactPolicy ?? DEVELOPMENT_POLICY_DEFAULTS.docsImpactPolicy,
    docsEnforcementPolicy:
      policy?.docsEnforcementPolicy ??
      DEVELOPMENT_POLICY_DEFAULTS.docsEnforcementPolicy,
    reconciliationPolicy:
      policy?.reconciliationPolicy ??
      DEVELOPMENT_POLICY_DEFAULTS.reconciliationPolicy,
    developmentLinkPolicy:
      policy?.developmentLinkPolicy ??
      DEVELOPMENT_POLICY_DEFAULTS.developmentLinkPolicy,
  })
}

function normalizeSnapshotValue(
  value: unknown
): TrackingPolicySnapshotLike | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const result = trackingPolicySnapshotSchema.safeParse({
    trackingMode:
      record.trackingMode ?? DEVELOPMENT_POLICY_DEFAULTS.trackingMode,
    planPolicy: record.planPolicy ?? DEVELOPMENT_POLICY_DEFAULTS.planPolicy,
    reportPolicy:
      record.reportPolicy ?? DEVELOPMENT_POLICY_DEFAULTS.reportPolicy,
    verificationPolicy:
      record.verificationPolicy ??
      DEVELOPMENT_POLICY_DEFAULTS.verificationPolicy,
    docsImpactPolicy:
      record.docsImpactPolicy ?? DEVELOPMENT_POLICY_DEFAULTS.docsImpactPolicy,
    docsEnforcementPolicy:
      record.docsEnforcementPolicy ??
      DEVELOPMENT_POLICY_DEFAULTS.docsEnforcementPolicy,
    reconciliationPolicy:
      record.reconciliationPolicy ??
      DEVELOPMENT_POLICY_DEFAULTS.reconciliationPolicy,
    developmentLinkPolicy:
      record.developmentLinkPolicy ??
      DEVELOPMENT_POLICY_DEFAULTS.developmentLinkPolicy,
  })
  return result.success ? result.data : null
}

export function parseTrackingPolicySnapshot(
  snapshot: string | Record<string, unknown> | null | undefined
): TrackingPolicySnapshotLike | null {
  if (!snapshot) return null
  if (typeof snapshot === 'string') {
    try {
      return normalizeSnapshotValue(JSON.parse(snapshot))
    } catch {
      return null
    }
  }
  return normalizeSnapshotValue(snapshot)
}

// Tracking expectations are stable per Run. A stored snapshot wins; missing
// snapshots or fields fall back to current defaults. The result determines what
// Projects expects for healthy tracking, never whether the Run may end.
export function resolveEffectiveRunTrackingPolicy(
  run: {
    trackingPolicySnapshot?: string | Record<string, unknown> | null
  },
  policy?: TrackingPolicyLike | null
): TrackingPolicySnapshotLike {
  const snapshot = parseTrackingPolicySnapshot(
    (run.trackingPolicySnapshot ?? null) as
      string | Record<string, unknown> | null
  )
  if (snapshot) return snapshot
  return snapshotFromPolicy(policy)
}

// Builds the immutable snapshot stored at Run creation from the project's
// current policy.
export function buildRunPolicySnapshot(
  policy: TrackingPolicyLike
): TrackingPolicySnapshotLike {
  return snapshotFromPolicy(policy)
}
