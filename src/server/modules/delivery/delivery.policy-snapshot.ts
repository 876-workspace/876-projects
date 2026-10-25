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
  docsTier1Gate?: boolean
  reconciliationPolicy?: string
  developmentLinkPolicy?: string
  policyVersion?: number | null
}

export type TrackingPolicySnapshotLike = TrackingPolicySnapshot

// Genuine v1 policy semantics, from the pre-v2 application defaults. Runs
// without a snapshot that resolve to policyVersion 1 are evaluated here so
// existing projects do not suddenly gain new tracking expectations. Note the
// v1 migration backfills reconciliationPolicy 'recommended': a stored
// 'required' on a version-1 row is ignored in favor of this legacy value.
export const LEGACY_V1_TRACKING_POLICY: TrackingPolicySnapshotLike = {
  version: 1,
  trackingMode: 'light',
  planPolicy: 'on-demand',
  reportPolicy: 'delegated-only',
  verificationPolicy: 'recommended',
  docsImpactPolicy: 'ask-on-change',
  docsEnforcementPolicy: 'advisory',
  docsTier1Gate: false,
  reconciliationPolicy: 'recommended',
  developmentLinkPolicy: 'when-known',
}

function snapshotFromPolicy(
  policy: Partial<TrackingPolicyLike> | null | undefined,
  version: 1 | 2
): TrackingPolicySnapshotLike {
  const defaults =
    version === 1 ? LEGACY_V1_TRACKING_POLICY : DEVELOPMENT_POLICY_DEFAULTS
  return trackingPolicySnapshotSchema.parse({
    version,
    trackingMode: policy?.trackingMode ?? defaults.trackingMode,
    planPolicy: policy?.planPolicy ?? defaults.planPolicy,
    reportPolicy: policy?.reportPolicy ?? defaults.reportPolicy,
    verificationPolicy:
      policy?.verificationPolicy ?? defaults.verificationPolicy,
    docsImpactPolicy: policy?.docsImpactPolicy ?? defaults.docsImpactPolicy,
    docsEnforcementPolicy:
      version === 1
        ? LEGACY_V1_TRACKING_POLICY.docsEnforcementPolicy
        : (policy?.docsEnforcementPolicy ?? defaults.docsEnforcementPolicy),
    docsTier1Gate:
      version === 1
        ? LEGACY_V1_TRACKING_POLICY.docsTier1Gate
        : (policy?.docsTier1Gate ?? defaults.docsTier1Gate),
    // These fields did not exist in v1. Ignore migration backfills and keep
    // their genuine legacy defaults while preserving all prior preferences.
    reconciliationPolicy:
      version === 1
        ? LEGACY_V1_TRACKING_POLICY.reconciliationPolicy
        : (policy?.reconciliationPolicy ?? defaults.reconciliationPolicy),
    developmentLinkPolicy:
      version === 1
        ? LEGACY_V1_TRACKING_POLICY.developmentLinkPolicy
        : (policy?.developmentLinkPolicy ?? defaults.developmentLinkPolicy),
  })
}

function normalizeSnapshotValue(
  value: unknown
): TrackingPolicySnapshotLike | null {
  const result = trackingPolicySnapshotSchema.safeParse(value)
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

// Tracking expectations are stable per Run. A stored snapshot wins; legacy
// runs without one resolve to v1 semantics. The result determines what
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
  // Snapshot-less Runs predate v2 and must not inherit a later project
  // adoption. While the project itself remains v1, retain its configurable
  // legacy preferences; once adopted, use canonical v1 compatibility.
  return policy?.policyVersion === 1
    ? snapshotFromPolicy(policy, 1)
    : LEGACY_V1_TRACKING_POLICY
}

// Builds the immutable snapshot stored at Run creation from the project's
// current policy. A version-1 project freezes legacy expectations; anything
// else snapshots v2 values.
export function buildRunPolicySnapshot(
  policy: TrackingPolicyLike & { policyVersion?: number | null }
): TrackingPolicySnapshotLike {
  return snapshotFromPolicy(policy, policy.policyVersion === 1 ? 1 : 2)
}
