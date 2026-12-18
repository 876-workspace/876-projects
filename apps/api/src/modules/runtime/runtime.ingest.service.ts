import {
  isTurnBoundaryKind,
  isWorkEvidenceKind,
  type RuntimeEventIngest,
  type RuntimeEventKind,
} from '@876/projects/runtime/envelope'
import { refineToolKind } from '@876/projects/runtime/tool-kinds'
import { scrubToTier0 } from '@876/projects/runtime/content-policy'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { resolveEnabledTenant } from '../delivery/index.js'
import { trackModelCalls } from '../product-telemetry/index.js'
import { resolveIngestBinding } from './runtime.binding.service.js'
import {
  recordObserverHeartbeat,
  validateObserverCredential,
} from './runtime.observer.service.js'
import { foldEventIntoProjection } from './runtime.projection.service.js'
import * as repository from './runtime.repository.js'
import {
  serializeRuntimeEvent,
  type SerializedRuntimeEvent,
} from './runtime.serializers.js'
import type { IngestEventsBody } from './runtime.schemas.js'

const TRANSPORT_AUTH_VERSION = 1

export type IngestedEventResult = {
  event: SerializedRuntimeEvent
  duplicate: boolean
  turnId: string | null
  itemId: string | null
}

function turnStopReason(kind: RuntimeEventKind): string | null {
  switch (kind) {
    case 'turn.completed':
      return 'completed'
    case 'turn.failed':
      return 'failed'
    case 'turn.cancelled':
      return 'cancelled'
    default:
      return null
  }
}

function scalarAttribute(
  attributes: Record<string, unknown>,
  key: string
): string | null {
  const value = attributes[key]
  return typeof value === 'string' ? value : null
}

function numericAttribute(
  attributes: Record<string, unknown>,
  key: string
): number | null {
  const value = attributes[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

async function maintainTurn(
  tenantId: string,
  binding: repository.RuntimeSessionBindingRow,
  event: RuntimeEventIngest,
  kind: RuntimeEventKind
): Promise<repository.ExecutionTurnRow | null> {
  const nativeTurnId = event.turnId ?? event.nativeItemId ?? null
  if (kind === 'turn.started') {
    const open = await repository.findOpenTurn(
      tenantId,
      binding.externalSessionId,
      binding.bindingGeneration,
      nativeTurnId
    )
    if (open) return open
    return repository.createTurn({
      id: generateId('executionTurn'),
      tenantId,
      executionId: binding.executionId,
      externalSessionId: binding.externalSessionId,
      bindingGeneration: binding.bindingGeneration,
      nativeTurnId,
      startedAt: toDbUnixSeconds(event.occurredAt),
      endedAt: null,
      stopReason: null,
      provenance: event.source,
    })
  }

  const stopReason = turnStopReason(kind)
  if (stopReason !== null) {
    const open = await repository.findOpenTurn(
      tenantId,
      binding.externalSessionId,
      binding.bindingGeneration,
      nativeTurnId
    )
    if (open) {
      await repository.closeTurn(
        tenantId,
        open.id,
        toDbUnixSeconds(event.occurredAt),
        stopReason
      )
      return open
    }
    return null
  }

  // Non-boundary events attach to the open turn when one exists.
  if (isTurnBoundaryKind(kind)) return null
  return repository.findOpenTurn(
    tenantId,
    binding.externalSessionId,
    binding.bindingGeneration,
    nativeTurnId
  )
}

type MaintainItemInput = {
  tenantId: string
  binding: repository.RuntimeSessionBindingRow
  event: RuntimeEventIngest
  turnRowId: string | null
  safeAttributes: Record<string, unknown>
}

async function createOpenItem(
  input: MaintainItemInput,
  item: { kind: string; title: string }
): Promise<string> {
  const { tenantId, binding, event, turnRowId, safeAttributes } = input
  const created = await repository.createItem({
    id: generateId('executionItem'),
    tenantId,
    executionId: binding.executionId,
    externalSessionId: binding.externalSessionId,
    bindingGeneration: binding.bindingGeneration,
    nativeItemId: event.nativeItemId ?? null,
    turnId: turnRowId,
    parentItemId: null,
    kind: item.kind,
    title: item.title,
    status: 'in_progress',
    startedAt: toDbUnixSeconds(event.occurredAt),
    endedAt: null,
    durationMs: null,
    safeAttributesJson: safeAttributes,
    contentRef: null,
    provenance: event.source,
  })
  return created.id
}

/**
 * Closes the open item for this native id, or records an instant
 * terminal item when the start was never ingested (observer attached
 * mid-flight). Timelines stay complete without inventing brackets.
 */
async function closeOrInstantItem(
  input: MaintainItemInput,
  item: { kind: string; title: string; status: 'completed' | 'failed' }
): Promise<string | null> {
  const { tenantId, binding, event, turnRowId, safeAttributes } = input
  const occurredAt = toDbUnixSeconds(event.occurredAt)
  if (event.nativeItemId != null) {
    const open = await repository.findOpenItem(
      tenantId,
      binding.externalSessionId,
      event.nativeItemId,
      binding.bindingGeneration
    )
    if (open) {
      await repository.closeItem(tenantId, open.id, occurredAt, item.status)
      return open.id
    }
  }
  const created = await repository.createItem({
    id: generateId('executionItem'),
    tenantId,
    executionId: binding.executionId,
    externalSessionId: binding.externalSessionId,
    bindingGeneration: binding.bindingGeneration,
    nativeItemId: event.nativeItemId ?? null,
    turnId: turnRowId,
    parentItemId: null,
    kind: item.kind,
    title: item.title,
    status: item.status,
    startedAt: occurredAt,
    endedAt: occurredAt,
    durationMs: null,
    safeAttributesJson: safeAttributes,
    contentRef: null,
    provenance: event.source,
  })
  return created.id
}

async function recordModelCall(
  tenantId: string,
  itemId: string,
  safeAttributes: Record<string, unknown>
): Promise<void> {
  await repository.createModelCall({
    tenantId,
    itemId,
    model: scalarAttribute(safeAttributes, 'model'),
    tokensIn:
      numericAttribute(safeAttributes, 'tokensIn') ??
      numericAttribute(safeAttributes, 'inputTokens'),
    tokensOut:
      numericAttribute(safeAttributes, 'tokensOut') ??
      numericAttribute(safeAttributes, 'outputTokens'),
    tokensCached:
      numericAttribute(safeAttributes, 'tokensCached') ??
      numericAttribute(safeAttributes, 'cachedTokens'),
    latencyMs:
      numericAttribute(safeAttributes, 'latencyMs') ??
      numericAttribute(safeAttributes, 'durationMs'),
    costUsd:
      numericAttribute(safeAttributes, 'costUsd') ??
      numericAttribute(safeAttributes, 'cost'),
    statusCode: scalarAttribute(safeAttributes, 'statusCode'),
    retryOf: null,
  })
}

async function maintainItem(
  tenantId: string,
  binding: repository.RuntimeSessionBindingRow,
  event: RuntimeEventIngest,
  kind: RuntimeEventKind,
  turnRowId: string | null,
  safeAttributes: Record<string, unknown>
): Promise<string | null> {
  const input: MaintainItemInput = {
    tenantId,
    binding,
    event,
    turnRowId,
    safeAttributes,
  }
  switch (kind) {
    case 'tool.started': {
      const toolName = scalarAttribute(safeAttributes, 'toolName')
      return createOpenItem(input, {
        kind: refineToolKind(event.harnessKey, toolName),
        title: toolName ?? 'tool',
      })
    }
    case 'tool.completed':
    case 'tool.failed': {
      const toolName = scalarAttribute(safeAttributes, 'toolName')
      return closeOrInstantItem(input, {
        kind: refineToolKind(event.harnessKey, toolName),
        title: toolName ?? 'tool',
        status: kind === 'tool.completed' ? 'completed' : 'failed',
      })
    }
    case 'model.started': {
      return createOpenItem(input, {
        kind: 'model_call',
        title: scalarAttribute(safeAttributes, 'model') ?? 'model',
      })
    }
    case 'model.completed':
    case 'model.failed': {
      const itemId = await closeOrInstantItem(input, {
        kind: 'model_call',
        title: scalarAttribute(safeAttributes, 'model') ?? 'model',
        status: kind === 'model.completed' ? 'completed' : 'failed',
      })
      if (itemId !== null) await recordModelCall(tenantId, itemId, safeAttributes)
      return itemId
    }
    case 'approval.requested': {
      return createOpenItem(input, {
        kind: 'approval',
        title: scalarAttribute(safeAttributes, 'toolName') ?? 'Approval',
      })
    }
    case 'approval.decided': {
      return closeOrInstantItem(input, {
        kind: 'approval',
        title: scalarAttribute(safeAttributes, 'toolName') ?? 'Approval',
        status: 'completed',
      })
    }
    case 'subagent.started': {
      return createOpenItem(input, {
        kind: 'subagent',
        title: scalarAttribute(safeAttributes, 'role') ?? 'subagent',
      })
    }
    case 'subagent.completed': {
      return closeOrInstantItem(input, {
        kind: 'subagent',
        title: scalarAttribute(safeAttributes, 'role') ?? 'subagent',
        status: 'completed',
      })
    }
    case 'compaction.started': {
      return createOpenItem(input, {
        kind: 'compaction',
        title: 'Compaction',
      })
    }
    case 'compaction.completed': {
      return closeOrInstantItem(input, {
        kind: 'compaction',
        title: 'Compaction',
        status: 'completed',
      })
    }
    case 'quota.exhausted': {
      return closeOrInstantItem(input, {
        kind: 'error',
        title: 'Usage exhausted',
        status: 'failed',
      })
    }
    default:
      return null
  }
}

async function ingestOne(
  tenantId: string,
  observer: repository.RuntimeObserverRow,
  binding: repository.RuntimeSessionBindingRow,
  credentialId: string,
  event: RuntimeEventIngest
): Promise<IngestedEventResult> {
  const observerInstanceId = observer.id
  const duplicate = await repository.findEventBySourceId(
    tenantId,
    observerInstanceId,
    event.sourceEventId
  )
  if (duplicate) {
    return {
      event: serializeRuntimeEvent(duplicate),
      duplicate: true,
      turnId: null,
      itemId: null,
    }
  }

  const scrubbed = scrubToTier0(event.safeAttributes)
  const receivedAt = nowUnixSeconds()
  const row = await repository.createEvent({
    id: generateId('runtimeEvent'),
    tenantId,
    projectId: observer.projectId,
    sourceEventId: event.sourceEventId,
    executionId: binding.executionId,
    externalSessionId: event.externalSessionId,
    bindingGeneration: binding.bindingGeneration,
    observerInstanceId,
    kind: event.kind,
    occurredAt: toDbUnixSeconds(event.occurredAt),
    receivedAt: toDbUnixSeconds(receivedAt),
    source: event.source,
    sourceEventName: event.sourceEventName ?? null,
    turnId: event.turnId ?? null,
    parentEventId: event.parentEventId ?? null,
    nativeItemId: event.nativeItemId ?? null,
    safeAttributesJson: scrubbed.attributes,
    omittedAttributes: scrubbed.omitted,
    credentialId,
    sessionBindingId: binding.id,
    transportAuthVersion: TRANSPORT_AUTH_VERSION,
  })

  const turnRow = await maintainTurn(tenantId, binding, event, event.kind)
  const turnRowId = turnRow?.id ?? null
  const itemId = await maintainItem(
    tenantId,
    binding,
    event,
    event.kind,
    turnRowId,
    scrubbed.attributes
  )

  await repository.recordRecognizedEvent(
    tenantId,
    observerInstanceId,
    event.kind,
    toDbUnixSeconds(event.occurredAt),
    toDbUnixSeconds(receivedAt)
  )

  // A turn boundary that closes the turn leaves no open turn behind.
  const turnClosed = turnStopReason(event.kind) !== null
  if (binding.executionId !== null) {
    await foldEventIntoProjection(tenantId, binding.executionId, {
      kind: event.kind,
      occurredAt: event.occurredAt,
      safeAttributes: scrubbed.attributes,
      openTurnId: turnClosed ? null : turnRowId,
      openTurnStartedAt:
        turnClosed || !turnRow ? null : Number(turnRow.startedAt),
      observerHealth: observer.health,
    })
    if (isWorkEvidenceKind(event.kind))
      await repository.touchExecutionActivityIfStale(
        tenantId,
        binding.executionId,
        toDbUnixSeconds(event.occurredAt)
      )
  }

  return {
    event: serializeRuntimeEvent(row),
    duplicate: false,
    turnId: turnRowId,
    itemId,
  }
}

/**
 * Append-only idempotent ingestion. Every event is validated against
 * the presenting observer credential and its session binding;
 * cross-session, cross-execution, and cross-project writes are
 * rejected. Retries with the same source event id return the stored
 * row without rewriting it.
 */
export async function ingestRuntimeEvents(
  organizationId: string,
  rawToken: string,
  body: IngestEventsBody
): Promise<ServiceResult<IngestedEventResult[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id

  const credential = await validateObserverCredential(organizationId, rawToken)
  if (credential.error !== null) return { data: null, error: credential.error }

  const observer = await repository.retrieveObserver(
    tenantId,
    credential.data.observerInstanceId
  )
  if (!observer || observer.stoppedAt !== null)
    return {
      data: null,
      error: getError('projects/runtime-observer-not-found'),
    }
  if (
    body.events.some(
      (event) =>
        event.organizationId !== organizationId ||
        event.harnessKey !== observer.harnessKey ||
        event.externalSessionId !== observer.externalSessionId ||
        (observer.projectId != null &&
          event.projectId != null &&
          event.projectId !== observer.projectId)
    )
  )
    return {
      data: null,
      error: getError('projects/runtime-cross-session-denied'),
    }
  const binding = await resolveIngestBinding(
    tenantId,
    observer.id,
    observer.projectId,
    observer.externalSessionId
  )
  if (!binding)
    return { data: null, error: getError('projects/runtime-binding-invalid') }
  if (
    binding.projectId !== null &&
    body.events.some(
      (event) =>
        event.projectId != null && event.projectId !== binding.projectId
    )
  )
    return {
      data: null,
      error: getError('projects/runtime-cross-session-denied'),
    }

  const results = await repository.withRuntimeTransaction(async () => {
    if (
      !(await repository.lockIngestAuthority(
        tenantId,
        observer.externalSessionId,
        observer.id,
        credential.data.credentialId,
        binding.id,
        toDbUnixSeconds(nowUnixSeconds())
      ))
    )
      return null
    const items: IngestedEventResult[] = []
    for (const event of body.events)
      items.push(
        await ingestOne(
          tenantId,
          observer,
          binding,
          credential.data.credentialId,
          event
        )
      )
    return items
  })
  if (results === null)
    return { data: null, error: getError('projects/runtime-binding-invalid') }
  // Model-call telemetry goes out only after the batch commits (D14: metadata only).
  const modelCallItemIds = results.flatMap((result) =>
    !result.duplicate &&
    result.itemId !== null &&
    (result.event.kind === 'model.completed' ||
      result.event.kind === 'model.failed')
      ? [result.itemId]
      : []
  )
  if (modelCallItemIds.length > 0)
    await trackModelCalls({
      tenantId,
      executionId: binding.executionId,
      harnessKey: observer.harnessKey,
      itemIds: modelCallItemIds,
    })
  // Proof of life: an observer delivering accepted events is observably
  // alive, so OTLP-first observers reach healthy without a separate
  // heartbeat caller. Per-event stats are already stored above; the empty
  // body preserves them while refreshing liveness and recomputing health.
  // Derived bookkeeping only — the events are stored either way, so a
  // heartbeat failure must not fail the batch.
  const accepted = results.filter((result) => !result.duplicate).length
  if (accepted > 0) {
    await recordObserverHeartbeat(
      organizationId,
      credential.data.observerInstanceId,
      {},
      { hasMcpActivity: false, hasProcessActivity: true }
    ).catch(() => null)
  }
  return { data: results, error: null }
}
