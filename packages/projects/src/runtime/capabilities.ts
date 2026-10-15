import { z } from 'zod'
import { observerHealthSchema } from './display-state.js'
import type { ObserverHealth } from './display-state.js'

/**
 * Observer capability contract (§9, P11). Missing capability is
 * unsupported, never inactivity: every execution carries what its
 * harness/adapter can report, and health is evaluated against it.
 */
export const observerCapabilitySchema = z.object({
  kind: z.string().min(1),
  expected: z.boolean(),
  source: z.string().min(1),
})
export type ObserverCapability = z.infer<typeof observerCapabilitySchema>

export const observerCapabilitiesSchema = z
  .array(observerCapabilitySchema)
  .max(100)
export type ObserverCapabilities = z.infer<typeof observerCapabilitiesSchema>

export const observerStatsSchema = z.object({
  recognizedEventsTotal: z.number().int().min(0),
  recognizedByClass: z.record(z.string(), z.number().int().min(0)),
  malformedEventsTotal: z.number().int().min(0),
  lastSourceByteOrSequence: z.number().nullable().optional(),
  lastHeartbeatAt: z.number().int().nullable(),
  lastRecognizedEventAt: z.number().int().nullable(),
})
export type ObserverStats = z.infer<typeof observerStatsSchema>

/** Corroborating activity from outside the observer itself. */
export const observerCorroborationSchema = z.object({
  hasMcpActivity: z.boolean(),
  hasProcessActivity: z.boolean(),
  hasOpenTurn: z.boolean(),
})
export type ObserverCorroboration = z.infer<
  typeof observerCorroborationSchema
>

export const observerHealthPolicySchema = z.object({
  /** Heartbeat freshness window; beyond it the observer is lost. */
  heartbeatFreshness: z.number().int().positive(),
  /** Baseline window for blind detection; null until measured. */
  tBlind: z.number().int().positive().nullable(),
})
export type ObserverHealthPolicy = z.infer<typeof observerHealthPolicySchema>

export const DEFAULT_OBSERVER_HEALTH_POLICY: ObserverHealthPolicy = {
  heartbeatFreshness: 5 * 60,
  tBlind: null,
}

export type ObserverHealthInput = {
  now: number
  stats: ObserverStats
  capabilities: ObserverCapabilities
  corroboration: ObserverCorroboration
  startedAt: number | null
  stoppedAt: number | null
  /** Malformed-event rate above this marks the observer degraded. */
  malformedRateThreshold?: number
}

/**
 * First-class observer health (§9). A healthy process that recognizes
 * zero events while corroborating activity exists is blind, not healthy.
 * MCP traffic corroborates but never upgrades an execution to working
 * by itself; that upgrade lives in display-state, not here.
 */
export function computeObserverHealth(
  input: ObserverHealthInput,
  policy: ObserverHealthPolicy = DEFAULT_OBSERVER_HEALTH_POLICY
): ObserverHealth {
  const {
    now,
    stats,
    capabilities,
    corroboration,
    startedAt,
    stoppedAt,
  } = input
  const malformedRateThreshold = input.malformedRateThreshold ?? 0.25

  if (stoppedAt != null) return 'stopped'

  const expectsRuntimeEvents = capabilities.some(
    (capability) => capability.expected
  )
  if (!expectsRuntimeEvents) return 'unsupported'

  if (startedAt == null) return 'starting'
  const heartbeatAge =
    stats.lastHeartbeatAt == null ? Infinity : now - stats.lastHeartbeatAt
  if (heartbeatAge > policy.heartbeatFreshness) return 'lost'

  const total =
    stats.recognizedEventsTotal + stats.malformedEventsTotal
  if (
    total > 0 &&
    stats.malformedEventsTotal / total >= malformedRateThreshold
  )
    return 'degraded'

  const corroborated =
    corroboration.hasMcpActivity ||
    corroboration.hasProcessActivity ||
    corroboration.hasOpenTurn
  const recognizedNone = stats.recognizedEventsTotal === 0
  const blindWindowElapsed =
    policy.tBlind == null || now - startedAt >= policy.tBlind
  if (corroborated && recognizedNone && blindWindowElapsed) return 'blind'

  return 'healthy'
}

/**
 * Merge adapter-declared capabilities over the harness baseline. The
 * adapter can only narrow what it supports, never widen the baseline.
 */
export function mergeCapabilities(
  baseline: ObserverCapabilities,
  declared: ObserverCapabilities
): ObserverCapabilities {
  const declaredByKind = new Map(
    declared.map((capability) => [capability.kind, capability])
  )
  return baseline.map((base) => {
    const override = declaredByKind.get(base.kind)
    if (!override) return base
    return {
      kind: base.kind,
      expected: base.expected && override.expected,
      source: override.source || base.source,
    }
  })
}

export { observerHealthSchema }
export type { ObserverHealth }
