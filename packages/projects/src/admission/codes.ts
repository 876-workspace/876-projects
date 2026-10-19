import { z } from 'zod'

/**
 * Read-time admission states (§4.1). Derived fresh on every read; never
 * stored as a flag. `idle` is reserved for turn-aware Phase 1 inputs.
 */
export const admissionStateSchema = z.enum([
  'pending',
  'admitted',
  'repair_required',
  'blocked_external',
  'idle',
  'no_signal',
  'terminal',
])
export type AdmissionState = z.infer<typeof admissionStateSchema>

/** Machine-readable cause for a non-admitted (or downgraded) verdict (§4.2). */
export const admissionReasonSchema = z.enum([
  'external-runtime-unavailable',
  'observer-incarnation-retired',
  'native-session-mismatch',
  'execution-session-mismatch',
  'observer-not-attached',
  'observer-degraded',
  'guard-unproven',
  'guard-bypass-detected',
  'credentials-unavailable',
  'hook-untrusted',
  'hook-disabled',
  'harness-version-uncertified',
  'server-unreachable',
])
export type AdmissionReasonCode = z.infer<typeof admissionReasonSchema>

/** Certified enforcement level (§3.2). Comes from the registry, never hand-set. */
export const enforcementLevelSchema = z.enum(['L0', 'L1', 'L2', 'L3'])
export type EnforcementLevel = z.infer<typeof enforcementLevelSchema>

/** Server read-time admission projection served per execution. */
export const executionAdmissionSchema = z.object({
  presenceObservedAt: z.number().nullable().optional(),
  state: admissionStateSchema,
  reasonCode: admissionReasonSchema.nullable(),
  level: enforcementLevelSchema,
  executionId: z.string(),
  observedAt: z.number(),
  admissionSegmentId: z.string().nullable().optional(),
})
export type ExecutionAdmissionProjection = z.infer<
  typeof executionAdmissionSchema
>
