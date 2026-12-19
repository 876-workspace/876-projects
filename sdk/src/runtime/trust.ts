import { z } from 'zod'

/**
 * Evidence trust tiers (§14, P9). Runtime telemetry may support display
 * state, activity, health, timing, and coverage diagnostics. It may
 * never satisfy acceptance criteria, verification pass/fail, review
 * approval, semantic Task completion, or Run completion.
 */
export const runtimeOnlyProvenanceSchema = z.enum([
  'otlp',
  'hook',
  'native-log',
  'log',
  'plugin',
  'process',
  't3',
  'rex',
])
export type RuntimeOnlyProvenance = z.infer<typeof runtimeOnlyProvenanceSchema>

export const semanticCapableProvenanceSchema = z.enum([
  'manual',
  'mcp',
  'derived',
  'import',
])
export type SemanticCapableProvenance = z.infer<
  typeof semanticCapableProvenanceSchema
>

export const evidenceProvenanceSchema = z.union([
  runtimeOnlyProvenanceSchema,
  semanticCapableProvenanceSchema,
])
export type EvidenceProvenance = z.infer<typeof evidenceProvenanceSchema>

const RUNTIME_ONLY: ReadonlySet<string> = new Set(
  runtimeOnlyProvenanceSchema.options
)

export function isRuntimeOnlyProvenance(
  provenance: string | null | undefined
): boolean {
  return provenance != null && RUNTIME_ONLY.has(provenance)
}

/**
 * Gate check for semantic writes (verification, completion). Omitted
 * provenance stays admissible for backward compatibility; an explicit
 * runtime-only provenance is rejected at the owning service boundary.
 */
export function assertSemanticGateProvenance(
  provenance: string | null | undefined
): { ok: true } | { ok: false; reason: string } {
  if (isRuntimeOnlyProvenance(provenance))
    return { ok: false, reason: 'runtime-only-provenance' }
  return { ok: true }
}

/**
 * Evidence recorded from a provider (GitHub check rollups). It is shown beside
 * 876 verification and never replaces it: no gate accepts it as proof. It is
 * not in `evidenceProvenanceSchema`, so API callers cannot write it.
 */
export const EXTERNAL_EVIDENCE_PROVENANCE = 'external'

export function isExternalProvenance(
  provenance: string | null | undefined
): boolean {
  return provenance === EXTERNAL_EVIDENCE_PROVENANCE
}

/** Plain-words label for where a Verification row came from. */
export function describeEvidenceProvenance(
  provenance: string | null | undefined
): string | null {
  return isExternalProvenance(provenance) ? 'GitHub evidence' : null
}
