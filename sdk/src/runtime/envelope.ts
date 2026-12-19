import { z } from 'zod'

/**
 * Normalized runtime event envelope (§6). Stable across harnesses: every
 * adapter/OTLP mapper normalizes into this shape before persistence.
 * executionId is nullable because telemetry can start before Projects
 * registration; events bind later through immutable binding generations.
 */
export const runtimeEventKindSchema = z.enum([
  'session.started',
  'session.idle',
  'session.ended',
  'turn.started',
  'turn.completed',
  'turn.failed',
  'turn.cancelled',
  'model.started',
  'model.completed',
  'model.failed',
  'tool.started',
  'tool.completed',
  'tool.failed',
  'approval.requested',
  'approval.decided',
  'quota.exhausted',
  'compaction.started',
  'compaction.completed',
  'subagent.started',
  'subagent.completed',
  'observer.heartbeat',
  'observer.warning',
])
export type RuntimeEventKind = z.infer<typeof runtimeEventKindSchema>

export const runtimeEventSourceSchema = z.enum([
  'otlp',
  'hook',
  'native-log',
  'plugin',
  'process',
  'mcp',
  't3',
  'rex',
  'derived',
])
export type RuntimeEventSource = z.infer<typeof runtimeEventSourceSchema>

export const runtimeEventIntegritySchema = z.object({
  credentialId: z.string().min(1),
  sessionBindingId: z.string().min(1),
  transportAuthVersion: z.number().int().min(1),
})
export type RuntimeEventIntegrity = z.infer<typeof runtimeEventIntegritySchema>

export const runtimeEventEnvelopeSchema = z
  .object({
    id: z.string().min(1),
    occurredAt: z.number().int(),
    receivedAt: z.number().int(),
    organizationId: z.string().min(1),
    projectId: z.string().nullable(),
    executionId: z.string().nullable(),
    harnessSessionId: z.string().nullable(),
    externalSessionId: z.string().min(1),
    bindingGeneration: z.number().int().min(0),
    observerInstanceId: z.string().min(1),
    harnessKey: z.string().min(1),
    harnessVersion: z.string().nullable(),
    source: runtimeEventSourceSchema,
    kind: runtimeEventKindSchema,
    sourceEventName: z.string().nullable(),
    turnId: z.string().nullable(),
    parentEventId: z.string().nullable(),
    nativeItemId: z.string().nullable(),
    safeAttributes: z.record(z.string(), z.unknown()),
    integrity: runtimeEventIntegritySchema,
  })
  .strict()
export type RuntimeEventEnvelope = z.infer<typeof runtimeEventEnvelopeSchema>

/**
 * Client ingest shape: the observer supplies its own idempotency key and
 * credential; the server stamps id, receivedAt, binding generation, and
 * the integrity block after validating the credential and binding.
 */
export const runtimeEventIngestSchema = z
  .object({
    sourceEventId: z.string().min(1).max(300),
    credentialId: z.string().min(1),
    occurredAt: z.number().int(),
    organizationId: z.string().min(1),
    projectId: z.string().nullable().optional(),
    externalSessionId: z.string().min(1).max(300),
    harnessKey: z.string().min(1),
    harnessVersion: z.string().max(100).nullable().optional(),
    source: runtimeEventSourceSchema,
    kind: runtimeEventKindSchema,
    sourceEventName: z.string().max(300).nullable().optional(),
    turnId: z.string().max(300).nullable().optional(),
    parentEventId: z.string().max(300).nullable().optional(),
    nativeItemId: z.string().max(300).nullable().optional(),
    safeAttributes: z.record(z.string(), z.unknown()).default({}),
  })
  .strict()
export type RuntimeEventIngest = z.infer<typeof runtimeEventIngestSchema>

const SESSION_BOUNDARY_KINDS: ReadonlySet<RuntimeEventKind> = new Set([
  'session.started',
  'session.idle',
  'session.ended',
])

const TURN_BOUNDARY_KINDS: ReadonlySet<RuntimeEventKind> = new Set([
  'turn.started',
  'turn.completed',
  'turn.failed',
  'turn.cancelled',
])

const APPROVAL_KINDS: ReadonlySet<RuntimeEventKind> = new Set([
  'approval.requested',
  'approval.decided',
])

const MODEL_KINDS: ReadonlySet<RuntimeEventKind> = new Set([
  'model.started',
  'model.completed',
  'model.failed',
])

const TOOL_KINDS: ReadonlySet<RuntimeEventKind> = new Set([
  'tool.started',
  'tool.completed',
  'tool.failed',
])

const OBSERVER_KINDS: ReadonlySet<RuntimeEventKind> = new Set([
  'observer.heartbeat',
  'observer.warning',
])

export function isSessionBoundaryKind(kind: RuntimeEventKind): boolean {
  return SESSION_BOUNDARY_KINDS.has(kind)
}

export function isTurnBoundaryKind(kind: RuntimeEventKind): boolean {
  return TURN_BOUNDARY_KINDS.has(kind)
}

export function isApprovalKind(kind: RuntimeEventKind): boolean {
  return APPROVAL_KINDS.has(kind)
}

export function isModelKind(kind: RuntimeEventKind): boolean {
  return MODEL_KINDS.has(kind)
}

export function isToolKind(kind: RuntimeEventKind): boolean {
  return TOOL_KINDS.has(kind)
}

export function isObserverKind(kind: RuntimeEventKind): boolean {
  return OBSERVER_KINDS.has(kind)
}

/** Runtime proof of work: model/tool/turn activity classes. */
export function isWorkEvidenceKind(kind: RuntimeEventKind): boolean {
  return (
    isModelKind(kind) ||
    isToolKind(kind) ||
    isTurnBoundaryKind(kind) ||
    kind === 'subagent.started' ||
    kind === 'subagent.completed' ||
    kind === 'compaction.started' ||
    kind === 'compaction.completed'
  )
}
