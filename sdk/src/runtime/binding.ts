import { z } from 'zod'

/**
 * Late binding protocol (§7). The native harness may emit events before
 * the model has created or claimed a Projects Execution, so events are
 * accepted against native session identity and bound later through an
 * immutable binding generation. An old binding is never mutated.
 */
export const runtimeSessionBindingSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  projectId: z.string().nullable(),
  externalSessionId: z.string().min(1),
  harnessSessionId: z.string().nullable(),
  executionId: z.string().nullable(),
  bindingGeneration: z.number().int().min(0),
  observerInstanceId: z.string().min(1),
  machineId: z.string().nullable().optional(),
  harnessVersion: z.string().nullable().optional(),
  boundAt: z.number().int(),
  endedAt: z.number().int().nullable(),
})
export type RuntimeSessionBinding = z.infer<typeof runtimeSessionBindingSchema>

/**
 * Bounded window in which unbound events stay eligible for a later
 * Execution claim. A policy default, tunable per project once baselines
 * show how long native sessions predate registration.
 */
export const DEFAULT_BINDING_WINDOW_SECONDS = 24 * 3600

export type BindingClaimRequest = {
  now: number
  externalSessionId: string
  harnessSessionId: string | null
  executionId: string
  current: RuntimeSessionBinding | null
}

export type BindingClaimDecision =
  | { action: 'reuse'; binding: RuntimeSessionBinding }
  | { action: 'create'; bindingGeneration: number }
  | { action: 'reject'; reason: string }

/**
 * Pure claim decision. Same native session plus same execution reuses
 * the binding; a new runtime or takeover mints a new generation.
 * A claim for a different execution on a live bound session is rejected:
 * one live binding owns one execution, history is never rewritten.
 */
export function decideBindingClaim(
  request: BindingClaimRequest
): BindingClaimDecision {
  const { current, externalSessionId, executionId } = request
  if (current == null) return { action: 'create', bindingGeneration: 0 }
  if (current.externalSessionId !== externalSessionId)
    return { action: 'reject', reason: 'binding-session-mismatch' }
  if (current.executionId === executionId && current.endedAt == null)
    return { action: 'reuse', binding: current }
  if (current.executionId != null && current.endedAt == null)
    return { action: 'reject', reason: 'binding-execution-conflict' }
  // Claim on an unbound or ended binding mints a new immutable
  // generation; the old row is ended, never mutated.
  return {
    action: 'create',
    bindingGeneration: current.bindingGeneration + 1,
  }
}

export type UnboundEventRef = {
  externalSessionId: string
  bindingGeneration: number
  occurredAt: number
}

/**
 * Whether an unbound event is still eligible for association when an
 * Execution claims the native session. Events outside the window stay
 * retained but unassociated; they are never rewritten or duplicated.
 */
export function isUnboundEventEligible(
  event: UnboundEventRef,
  binding: RuntimeSessionBinding,
  now: number,
  windowSeconds: number = DEFAULT_BINDING_WINDOW_SECONDS
): boolean {
  return (
    event.externalSessionId === binding.externalSessionId &&
    event.bindingGeneration === binding.bindingGeneration &&
    event.occurredAt <= now &&
    now - event.occurredAt <= windowSeconds
  )
}
