import { z } from 'zod'
import {
  executionDisplayStateDetailSchema,
  nativeSessionStateSchema,
  observerHealthSchema,
  type NativeSessionState,
  type ObserverHealth,
} from './display-state'
import {
  isApprovalKind,
  isModelKind,
  isToolKind,
  isWorkEvidenceKind,
  type RuntimeEventKind,
} from './envelope'
import {
  admissionReasonSchema,
  admissionStateSchema,
  enforcementLevelSchema,
} from '../admission/codes'
import type { AdmissionVerdict } from '../admission/derive'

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
    lastEventKind != null && lastEventAt != null && now - lastEventAt <= tActive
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
  const missingClasses = expectedClasses.filter((kind) => !observed.has(kind))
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

/**
 * Live execution dimensions (§12.3): admission, todo source, and
 * enforcement stay separate from work lifecycle and runtime activity.
 * Semantic lifecycle (run/step/task status) must never mutate merely
 * because one of these dimensions degrades.
 */
export const executionTodoSourceSchema = z.enum([
  'native',
  'projects-fallback',
  'degraded',
  'unavailable',
])
export type ExecutionTodoSource = z.infer<typeof executionTodoSourceSchema>

export const executionRuntimeDimensionsSchema = z.object({
  admission: admissionStateSchema,
  admissionReason: admissionReasonSchema.nullable(),
  todoSource: executionTodoSourceSchema,
  enforcement: enforcementLevelSchema,
})
export type ExecutionRuntimeDimensions = z.infer<
  typeof executionRuntimeDimensionsSchema
>

export type RuntimeDimensionsInput = {
  verdict: AdmissionVerdict
  /** Non-stale native sync links for this execution's session. */
  freshLinks: number
  /** Stale native sync links for this execution's session. */
  staleLinks: number
  /** Run has harness-origin tasks (native writes, linked or not). */
  hasNativeTasks: boolean
  /** Run has projects-origin tasks (fallback/manual). */
  hasProjectsTasks: boolean
}

/**
 * Project the §12.3 dimensions from a read-time verdict plus native-sync
 * bookkeeping. Sync links are the mirror's freshness proof: native tasks
 * without live links mean degraded visibility, never silent health.
 */
export function projectRuntimeDimensions(
  input: RuntimeDimensionsInput
): ExecutionRuntimeDimensions {
  const { verdict, freshLinks, staleLinks, hasNativeTasks, hasProjectsTasks } =
    input
  let todoSource: ExecutionTodoSource
  if (freshLinks > 0 && staleLinks === 0) todoSource = 'native'
  else if (freshLinks > 0 || staleLinks > 0 || hasNativeTasks)
    todoSource = 'degraded'
  else if (hasProjectsTasks) todoSource = 'projects-fallback'
  else todoSource = 'unavailable'
  return {
    admission: verdict.state,
    admissionReason: verdict.reasonCode,
    todoSource,
    enforcement: verdict.level,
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
