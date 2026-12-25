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
  refreshObserverHealth,
  validateObserverCredential,
} from './runtime.observer.service.js'
import {
  foldEventsIntoProjection,
  type ProjectionFoldInput,
} from './runtime.projection.service.js'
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

/** The native turn an event names, or the item that stands in for it. */
const nativeTurnOf = (event: RuntimeEventIngest) =>
  event.turnId ?? event.nativeItemId ?? null

const isBoundary = (event: RuntimeEventIngest) =>
  event.kind === 'turn.started' || turnStopReason(event.kind) !== null

/** Opens or closes the turn at a boundary. Null when there is none to close. */
async function moveTurn(
  tenantId: string,
  binding: repository.RuntimeSessionBindingRow,
  event: RuntimeEventIngest
): Promise<repository.ExecutionTurnRow | null> {
  const nativeTurnId = nativeTurnOf(event)
  const open = await repository.findOpenTurn(
    tenantId,
    binding.externalSessionId,
    binding.bindingGeneration,
    nativeTurnId
  )
  if (event.kind === 'turn.started') {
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

  if (open)
    await repository.closeTurn(
      tenantId,
      open.id,
      toDbUnixSeconds(event.occurredAt),
      turnStopReason(event.kind)
    )
  return open
}

/** Event kinds that may close an item that an earlier event opened. */
const ITEM_ENDINGS = new Set<RuntimeEventKind>([
  'tool.completed',
  'tool.failed',
  'model.completed',
  'model.failed',
  'approval.decided',
  'subagent.completed',
  'compaction.completed',
  'quota.exhausted',
])

/**
 * The items a batch opens and closes, held until `save` writes them together.
 * An item that opens and closes within one batch is written once, closed.
 */
async function itemLedger(
  tenantId: string,
  binding: repository.RuntimeSessionBindingRow,
  events: readonly RuntimeEventIngest[]
) {
  const nativeIds = [
    ...new Set(
      events.flatMap((event) =>
        ITEM_ENDINGS.has(event.kind) && event.nativeItemId != null
          ? [event.nativeItemId]
          : []
      )
    ),
  ]
  let stored = nativeIds.length
    ? await repository.listOpenItems(
        tenantId,
        binding.externalSessionId,
        nativeIds,
        binding.bindingGeneration
      )
    : []
  const created: repository.NewItem[] = []
  const closed: { id: string; endedAt: bigint; status: string }[] = []
  const calls: repository.NewModelCall[] = []

  return {
    create(item: repository.NewItem): string {
      created.push(item)
      return item.id
    },
    /** Closes the newest open item of a native id. Null when none is open. */
    close(nativeItemId: string, endedAt: bigint, status: string) {
      const own = created
        .filter(
          (item) => item.nativeItemId === nativeItemId && item.endedAt === null
        )
        .reduce<repository.NewItem | null>(
          (newest, item) =>
            newest && newest.startedAt > item.startedAt ? newest : item,
          null
        )
      const earlier = stored.find((item) => item.nativeItemId === nativeItemId)
      if (own && (!earlier || own.startedAt >= earlier.startedAt)) {
        own.endedAt = endedAt
        own.status = status
        return own.id
      }
      if (!earlier) return null
      stored = stored.filter((item) => item !== earlier)
      closed.push({ id: earlier.id, endedAt, status })
      return earlier.id
    },
    recordCall(call: repository.NewModelCall) {
      calls.push(call)
    },
    async save() {
      if (closed.length) await repository.closeItems(tenantId, closed)
      if (created.length) await repository.createItems(created)
      if (calls.length) await repository.createModelCalls(calls)
    },
  }
}

type ItemLedger = Awaited<ReturnType<typeof itemLedger>>

type MaintainItemInput = {
  tenantId: string
  binding: repository.RuntimeSessionBindingRow
  items: ItemLedger
  event: RuntimeEventIngest
  turnRowId: string | null
  safeAttributes: Record<string, unknown>
}

function createItem(
  input: MaintainItemInput,
  item: { kind: string; title: string; status: string; endedAt: bigint | null }
): string {
  const { tenantId, binding, event, turnRowId, safeAttributes } = input
  return input.items.create({
    id: generateId('executionItem'),
    tenantId,
    executionId: binding.executionId,
    externalSessionId: binding.externalSessionId,
    bindingGeneration: binding.bindingGeneration,
    nativeItemId: event.nativeItemId ?? null,
    turnId: turnRowId,
    parentItemId: null,
    ...item,
    startedAt: toDbUnixSeconds(event.occurredAt),
    durationMs: null,
    safeAttributesJson: safeAttributes,
    contentRef: null,
    provenance: event.source,
  })
}

const createOpenItem = (
  input: MaintainItemInput,
  item: { kind: string; title: string }
) => createItem(input, { ...item, status: 'in_progress', endedAt: null })

/**
 * Closes the open item for this native id, or records an instant
 * terminal item when the start was never ingested (observer attached
 * mid-flight). Timelines stay complete without inventing brackets.
 */
function closeOrInstantItem(
  input: MaintainItemInput,
  item: { kind: string; title: string; status: 'completed' | 'failed' }
): string {
  const { event, items } = input
  const endedAt = toDbUnixSeconds(event.occurredAt)
  const closedId =
    event.nativeItemId != null
      ? items.close(event.nativeItemId, endedAt, item.status)
      : null
  return closedId ?? createItem(input, { ...item, endedAt })
}

function recordModelCall(
  { tenantId, items, safeAttributes }: MaintainItemInput,
  itemId: string
): void {
  items.recordCall({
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

function maintainItem(input: MaintainItemInput): string | null {
  const { event, safeAttributes } = input
  const { kind } = event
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
      const itemId = closeOrInstantItem(input, {
        kind: 'model_call',
        title: scalarAttribute(safeAttributes, 'model') ?? 'model',
        status: kind === 'model.completed' ? 'completed' : 'failed',
      })
      recordModelCall(input, itemId)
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

/**
 * Keeps the turns of a batch. The open turns its events attach to are read
 * together, and again only after a boundary moved them.
 */
function turnMaintainer(
  tenantId: string,
  binding: repository.RuntimeSessionBindingRow,
  events: readonly RuntimeEventIngest[]
) {
  const nativeTurnIds = [
    ...new Set(
      events.filter((event) => !isBoundary(event)).map(nativeTurnOf)
    ),
  ]
  let open: Map<string | null, repository.ExecutionTurnRow> | null = null
  return async (event: RuntimeEventIngest) => {
    if (isBoundary(event)) {
      open = null
      return moveTurn(tenantId, binding, event)
    }
    if (isTurnBoundaryKind(event.kind)) return null
    open ??= new Map(
      (
        await repository.listOpenTurns(
          tenantId,
          binding.externalSessionId,
          binding.bindingGeneration,
          nativeTurnIds
        )
      ).map((turn) => [turn.nativeTurnId, turn])
    )
    return open.get(nativeTurnOf(event)) ?? null
  }
}

/**
 * Stores a batch of events: the events and their items in one write each, and
 * once what the batch only moves along (the observer's counters, the
 * projection and the activity clock). Only a turn boundary writes by itself.
 */
async function ingestBatch(
  tenantId: string,
  observer: repository.RuntimeObserverRow,
  binding: repository.RuntimeSessionBindingRow,
  credentialId: string,
  events: readonly RuntimeEventIngest[]
): Promise<{
  results: IngestedEventResult[]
  /** The observer with the batch counted; null when nothing was new. */
  counted: repository.RuntimeObserverRow | null
}> {
  const observerInstanceId = observer.id
  const stored = new Map(
    (
      await repository.findEventsBySourceIds(
        tenantId,
        observerInstanceId,
        events.map((event) => event.sourceEventId)
      )
    ).map((row) => [row.sourceEventId, row])
  )
  const receivedAt = nowUnixSeconds()
  const fresh = new Map<
    string,
    { event: RuntimeEventIngest; scrubbed: ReturnType<typeof scrubToTier0> }
  >()
  for (const event of events)
    if (!stored.has(event.sourceEventId) && !fresh.has(event.sourceEventId))
      fresh.set(event.sourceEventId, {
        event,
        scrubbed: scrubToTier0(event.safeAttributes),
      })
  const created = fresh.size
    ? await repository.createEvents(
        [...fresh.values()].map(({ event, scrubbed }) => ({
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
          payloadArchivedAt: null,
        }))
      )
    : []
  for (const row of created) stored.set(row.sourceEventId, row)

  const freshEvents = [...fresh.values()].map(({ event }) => event)
  const turnFor = turnMaintainer(tenantId, binding, freshEvents)
  const items = await itemLedger(tenantId, binding, freshEvents)
  const results: IngestedEventResult[] = []
  const folds: ProjectionFoldInput[] = []
  const pending = new Map(fresh)
  for (const { sourceEventId } of events) {
    const row = stored.get(sourceEventId)!
    const added = pending.get(sourceEventId)
    pending.delete(sourceEventId)
    if (!added) {
      results.push({
        event: serializeRuntimeEvent(row),
        duplicate: true,
        turnId: null,
        itemId: null,
      })
      continue
    }
    const { event, scrubbed } = added
    const turnRow = await turnFor(event)
    const turnRowId = turnRow?.id ?? null
    const itemId = maintainItem({
      tenantId,
      binding,
      items,
      event,
      turnRowId,
      safeAttributes: scrubbed.attributes,
    })
    // A turn boundary that closes the turn leaves no open turn behind.
    const turnClosed = turnStopReason(event.kind) !== null
    folds.push({
      kind: event.kind,
      occurredAt: event.occurredAt,
      safeAttributes: scrubbed.attributes,
      openTurnId: turnClosed ? null : turnRowId,
      openTurnStartedAt:
        turnClosed || !turnRow ? null : Number(turnRow.startedAt),
      observerHealth: observer.health,
    })
    results.push({
      event: serializeRuntimeEvent(row),
      duplicate: false,
      turnId: turnRowId,
      itemId,
    })
  }
  if (folds.length === 0) return { results, counted: null }

  await items.save()
  const totals = await repository.recordRecognizedEvents(
    tenantId,
    observerInstanceId,
    folds.map((fold) => fold.kind),
    toDbUnixSeconds(Math.max(...folds.map((fold) => fold.occurredAt))),
    toDbUnixSeconds(receivedAt)
  )
  if (binding.executionId !== null) {
    await foldEventsIntoProjection(tenantId, binding.executionId, folds)
    const worked = folds.filter((fold) => isWorkEvidenceKind(fold.kind))
    if (worked.length)
      await repository.touchExecutionActivityIfStale(
        tenantId,
        binding.executionId,
        toDbUnixSeconds(Math.max(...worked.map((fold) => fold.occurredAt)))
      )
  }
  return { results, counted: { ...observer, ...totals } }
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

  const { observer } = credential.data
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
    observer,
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

  const ingested = await repository.withRuntimeTransaction(async () => {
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
    return ingestBatch(
      tenantId,
      observer,
      binding,
      credential.data.credentialId,
      body.events
    )
  })
  if (ingested === null)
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
  const { results, counted } = ingested
  if (counted)
    await refreshObserverHealth(
      counted,
      {},
      { hasMcpActivity: false, hasProcessActivity: true }
    ).catch(() => null)
  return { data: results, error: null }
}
