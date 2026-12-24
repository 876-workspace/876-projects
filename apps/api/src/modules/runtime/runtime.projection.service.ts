import type {
  NativeSessionState,
  ObserverHealth,
} from '@876/projects/runtime/display-state'
import type { RuntimeEventKind } from '@876/projects/runtime/envelope'
import {
  deriveCoverage,
  deriveRuntimeActivity,
  describeCurrentActivity,
} from '@876/projects/runtime/projection'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { resolveEnabledTenant } from '../delivery/index.js'
import * as repository from './runtime.repository.js'
import {
  serializeRuntimeProjection,
  type SerializedRuntimeProjection,
} from './runtime.serializers.js'

const PROJECTION_ACTIVITY_WINDOW_SECONDS = 5 * 60

function sessionStateForKind(
  kind: RuntimeEventKind
): NativeSessionState | null {
  switch (kind) {
    case 'session.started':
      return 'active'
    case 'session.idle':
      return 'idle'
    case 'session.ended':
      return 'ended'
    default:
      return null
  }
}

function activityDetailForKind(
  kind: RuntimeEventKind,
  safeAttributes: Record<string, unknown>
): string | null {
  const toolName =
    typeof safeAttributes.toolName === 'string' ? safeAttributes.toolName : null
  switch (kind) {
    case 'tool.started':
    case 'tool.completed':
      return toolName ? `Running ${toolName}` : 'Running tool'
    case 'tool.failed':
      return toolName ? `${toolName} failed` : 'Tool failed'
    case 'model.started':
    case 'model.completed':
      return 'Generating response'
    case 'turn.started':
      return 'Working'
    case 'compaction.started':
      return 'Compacting context'
    case 'subagent.started':
      return 'Delegating subtask'
    default:
      return null
  }
}

/**
 * Coverage inputs from an observer row: declared expectations plus
 * accumulated observed classes.
 */
export function observerCoverageInputs(observer: {
  capabilitiesJson: unknown
  recognizedClassCounts: unknown
}): { expectedClasses: string[]; observedClasses: string[] } {
  const capabilities = Array.isArray(observer.capabilitiesJson)
    ? (observer.capabilitiesJson as { kind?: unknown; expected?: unknown }[])
    : []
  const counts = observer.recognizedClassCounts
  return {
    expectedClasses: capabilities
      .filter(
        (capability) =>
          typeof capability.kind === 'string' && capability.expected === true
      )
      .map((capability) => capability.kind as string),
    observedClasses:
      counts !== null && typeof counts === 'object' && !Array.isArray(counts)
        ? Object.keys(counts as Record<string, unknown>)
        : [],
  }
}

export type ProjectionFoldInput = {
  kind: RuntimeEventKind
  occurredAt: number
  safeAttributes: Record<string, unknown>
  openTurnId: string | null
  openTurnStartedAt: number | null
  observerHealth: string | null
}

function foldEvent(
  tenantId: string,
  executionId: string,
  existing: repository.ExecutionRuntimeProjectionRow | null,
  input: ProjectionFoldInput
): repository.ExecutionRuntimeProjectionRow {
  const nowSeconds = nowUnixSeconds()

  const sessionState =
    sessionStateForKind(input.kind) ??
    (existing?.nativeSessionState as NativeSessionState | null) ??
    null
  const approvalRequestedAt =
    input.kind === 'approval.requested'
      ? input.occurredAt
      : existing?.approvalRequestedAt === null ||
          existing?.approvalRequestedAt === undefined
        ? null
        : Number(existing.approvalRequestedAt)
  const approvalDecidedAt =
    input.kind === 'approval.decided'
      ? input.occurredAt
      : existing?.approvalDecidedAt === null ||
          existing?.approvalDecidedAt === undefined
        ? null
        : Number(existing.approvalDecidedAt)
  const quotaExhaustedAt =
    input.kind === 'quota.exhausted'
      ? input.occurredAt
      : input.kind === 'model.completed' &&
          existing?.quotaExhaustedAt != null &&
          input.occurredAt > Number(existing.quotaExhaustedAt)
        ? null
        : existing?.quotaExhaustedAt === null ||
            existing?.quotaExhaustedAt === undefined
          ? null
          : Number(existing.quotaExhaustedAt)

  const runtimeActivity = deriveRuntimeActivity({
    now: nowSeconds,
    lastEventKind: input.kind,
    lastEventAt: input.occurredAt,
    approvalRequestedAt,
    approvalDecidedAt,
    quotaExhaustedAt,
    openTurn: input.openTurnId !== null,
    observerHealth: (input.observerHealth as ObserverHealth | null) ?? null,
    nativeSessionState: sessionState,
    tActive: PROJECTION_ACTIVITY_WINDOW_SECONDS,
  })
  const currentActivity = describeCurrentActivity(
    runtimeActivity,
    activityDetailForKind(input.kind, input.safeAttributes)
  )

  const quotaFailures =
    input.kind === 'model.failed' || input.kind === 'tool.failed'
      ? ((existing?.quotaStateJson as { consecutiveFailures?: number } | null)
          ?.consecutiveFailures ?? 0) + 1
      : 0

  return {
    executionId,
    tenantId,
    observerHealth: input.observerHealth ?? existing?.observerHealth ?? null,
    nativeSessionState: sessionState,
    runtimeActivity,
    currentActivity,
    currentActivityAt:
      currentActivity === null ? null : toDbUnixSeconds(input.occurredAt),
    coverageJson: existing?.coverageJson ?? null,
    lastRuntimeEventAt: toDbUnixSeconds(input.occurredAt),
    lastMcpActivityAt: existing?.lastMcpActivityAt ?? null,
    quotaStateJson: {
      exhaustedAt: quotaExhaustedAt,
      consecutiveFailures: quotaFailures,
    },
    openTurnId: input.openTurnId,
    openTurnStartedAt:
      input.openTurnStartedAt === null
        ? null
        : toDbUnixSeconds(input.openTurnStartedAt),
    approvalRequestedAt:
      approvalRequestedAt === null
        ? null
        : toDbUnixSeconds(approvalRequestedAt),
    approvalDecidedAt:
      approvalDecidedAt === null ? null : toDbUnixSeconds(approvalDecidedAt),
    quotaExhaustedAt:
      quotaExhaustedAt === null ? null : toDbUnixSeconds(quotaExhaustedAt),
    updatedAt: toDbUnixSeconds(nowSeconds),
  }
}

/**
 * Fold a batch of events, in order, into the execution projection with one
 * read and one write. Only bound executions project; unbound events accumulate
 * silently until a claim associates them. Display state itself is composed at
 * read time, never stored.
 */
export async function foldEventsIntoProjection(
  tenantId: string,
  executionId: string,
  inputs: readonly ProjectionFoldInput[]
): Promise<void> {
  if (inputs.length === 0) return
  let projection = await repository.retrieveProjection(tenantId, executionId)
  for (const input of inputs)
    projection = foldEvent(tenantId, executionId, projection, input)
  await repository.upsertProjection(projection!)
}

/**
 * Seed an execution's projection coverage at claim time from the
 * observer's accumulated classes. Unbound telemetry already counted
 * on the observer; the claim carries that history forward so the
 * execution doesn't start blind to what came before it.
 */
export async function seedClaimCoverage(
  tenantId: string,
  executionId: string,
  expectedClasses: string[],
  observedClasses: string[],
  starting = false
): Promise<void> {
  const existing = await repository.retrieveProjection(tenantId, executionId)
  const nowSeconds = nowUnixSeconds()
  await repository.upsertProjection({
    executionId,
    tenantId,
    observerHealth: existing?.observerHealth ?? (starting ? 'starting' : null),
    nativeSessionState:
      existing?.nativeSessionState ?? (starting ? 'starting' : null),
    runtimeActivity: existing?.runtimeActivity ?? 'unknown',
    currentActivity: existing?.currentActivity ?? null,
    currentActivityAt: existing?.currentActivityAt ?? null,
    coverageJson: deriveCoverage({ expectedClasses, observedClasses }),
    lastRuntimeEventAt: existing?.lastRuntimeEventAt ?? null,
    lastMcpActivityAt: existing?.lastMcpActivityAt ?? null,
    quotaStateJson: existing?.quotaStateJson ?? null,
    openTurnId: existing?.openTurnId ?? null,
    openTurnStartedAt: existing?.openTurnStartedAt ?? null,
    approvalRequestedAt: existing?.approvalRequestedAt ?? null,
    approvalDecidedAt: existing?.approvalDecidedAt ?? null,
    quotaExhaustedAt: existing?.quotaExhaustedAt ?? null,
    updatedAt: toDbUnixSeconds(nowSeconds),
  })
}

export async function refreshProjectionCoverage(
  tenantId: string,
  executionId: string,
  expectedClasses: string[],
  observedClasses: string[]
): Promise<void> {
  const existing = await repository.retrieveProjection(tenantId, executionId)
  if (!existing) return
  await repository.upsertProjection({
    ...existing,
    coverageJson: deriveCoverage({ expectedClasses, observedClasses }),
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
}

export async function listProjections(
  organizationId: string,
  executionIds: string[]
): Promise<ServiceResult<SerializedRuntimeProjection[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const rows = await repository.listProjectionsByExecutionIds(
    tenantId,
    executionIds
  )
  return { data: rows.map(serializeRuntimeProjection), error: null }
}

export async function retrieveProjection(
  organizationId: string,
  executionId: string
): Promise<ServiceResult<SerializedRuntimeProjection | null>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveProjection(tenantId, executionId)
  return { data: row ? serializeRuntimeProjection(row) : null, error: null }
}

export async function recordMcpActivity(
  tenantId: string,
  executionId: string,
  atSeconds: number
): Promise<void> {
  const existing = await repository.retrieveProjection(tenantId, executionId)
  if (!existing) return
  await repository.upsertProjection({
    ...existing,
    lastMcpActivityAt: toDbUnixSeconds(atSeconds),
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
}
