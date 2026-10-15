import { z } from 'zod'
import {
  executionDisplayStateDetailSchema,
  nativeSessionStateSchema,
  observerHealthSchema,
  type NativeSessionState,
  type ObserverHealth,
} from './display-state.js'
import {
  isApprovalKind,
  isModelKind,
  isToolKind,
  isWorkEvidenceKind,
  type RuntimeEventKind,
} from './envelope.js'

/**
 * Server-side current projection contract (§22). The UI reads
 * projections, not full event scans. The service maintains the row
 * incrementally; these pure helpers derive each field so the fold and
 * full recompute share one implementation.
 */
export const runtimeActivitySchema = z.enum([
  'working',
  'tool',
  'model',
  'awaiting-approval',
  'quiet',
  'quota-exhausted',
  'unknown',
])
export type RuntimeActivity = z.infer<typeof runtimeActivitySchema>

export const executionRuntimeProjectionSchema = z.object({
  executionId: z.string().min(1),
  organizationId: z.string().min(1),
  observerHealth: observerHealthSchema.nullable(),
  nativeSessionState: nativeSessionStateSchema.nullable(),
  runtimeActivity: runtimeActivitySchema,
  // Composed at read time by the delivery projection from stored
  // runtime facts plus legacy evidence; never dual-written.
  display: executionDisplayStateDetailSchema.nullable(),
  currentActivity: z.string().nullable(),
  currentActivityAt: z.number().int().nullable(),
  coverage: z.object({
    expectedClasses: z.array(z.string()),
    observedClasses: z.array(z.string()),
    missingClasses: z.array(z.string()),
  }),
  lastRuntimeEventAt: z.number().int().nullable(),
  lastMcpActivityAt: z.number().int().nullable(),
  quotaState: z
    .object({
      exhaustedAt: z.number().int().nullable(),
      consecutiveFailures: z.number().int().min(0),
    })
    .nullable(),
  openTurnId: z.string().nullable(),
  updatedAt: z.number().int(),
})
export type ExecutionRuntimeProjection = z.infer<
  typeof executionRuntimeProjectionSchema
>

export type RuntimeActivityInput = {
  now: number
  lastEventKind: RuntimeEventKind | null
  lastEventAt: number | null
  approvalRequestedAt: number | null
  approvalDecidedAt: number | null
  quotaExhaustedAt: number | null
  openTurn: boolean
  observerHealth: ObserverHealth | null
  nativeSessionState: NativeSessionState | null
  /** Freshness window for event-derived activity. */
  tActive: number
}

/**
 * Derive current runtime activity. Quota and approval states come from
 * explicit events; work classes come from fresh model/tool/turn proof;
 * anything else is quiet or unknown. Semantic completion is never
 * inferred here.
 */
export function deriveRuntimeActivity(
  input: RuntimeActivityInput
): RuntimeActivity {
  const {
    now,
    lastEventKind,
    lastEventAt,
    approvalRequestedAt,
    approvalDecidedAt,
    quotaExhaustedAt,
    openTurn,
    observerHealth,
    nativeSessionState,
    tActive,
  } = input

  if (quotaExhaustedAt != null && now - quotaExhaustedAt <= tActive)
    return 'quota-exhausted'
  if (
    approvalRequestedAt != null &&
    (approvalDecidedAt == null || approvalDecidedAt < approvalRequestedAt)
  )
    return 'awaiting-approval'

  const freshEvent =
    lastEventKind != null &&
    lastEventAt != null &&
    now - lastEventAt <= tActive
  if (freshEvent && isToolKind(lastEventKind)) return 'tool'
  if (freshEvent && isModelKind(lastEventKind)) return 'model'
  if (freshEvent && isWorkEvidenceKind(lastEventKind)) return 'working'
  if (freshEvent && isApprovalKind(lastEventKind)) return 'awaiting-approval'

  if (observerHealth === 'healthy' && openTurn) return 'working'
  if (nativeSessionState === 'idle' || nativeSessionState === 'awaiting-input')
    return 'quiet'
  if (
    lastEventKind != null &&
    observerHealth != null &&
    observerHealth !== 'lost'
  )
    return 'quiet'
  return 'unknown'
}

export type CoverageInput = {
  expectedClasses: string[]
  observedClasses: string[]
}

export type RuntimeCoverage = {
  expectedClasses: string[]
  observedClasses: string[]
  missingClasses: string[]
  ratio: number | null
}

/**
 * Coverage: which expected runtime event classes have actually been
 * observed. Null ratio means the adapter declares no expectations
 * (unsupported), which must never read as zero coverage.
 */
export function deriveCoverage(input: CoverageInput): RuntimeCoverage {
  const { expectedClasses, observedClasses } = input
  const observed = new Set(observedClasses)
  const missingClasses = expectedClasses.filter(
    (kind) => !observed.has(kind)
  )
  return {
    expectedClasses: [...expectedClasses],
    observedClasses: [...observedClasses],
    missingClasses,
    ratio:
      expectedClasses.length === 0
        ? null
        : (expectedClasses.length - missingClasses.length) /
          expectedClasses.length,
  }
}

/** Human current-activity line for the Live card (§16.4). */
export function describeCurrentActivity(
  activity: RuntimeActivity,
  detail: string | null
): string | null {
  switch (activity) {
    case 'working':
      return detail ?? 'Working'
    case 'tool':
      return detail ?? 'Running tool'
    case 'model':
      return detail ?? 'Generating response'
    case 'awaiting-approval':
      return 'Awaiting approval'
    case 'quota-exhausted':
      return 'Usage exhausted'
    case 'quiet':
    case 'unknown':
      return null
  }
}
