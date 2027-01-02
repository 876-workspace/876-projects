import { AsyncLocalStorage } from 'node:async_hooks'

import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { runtimeEventPayload } from './runtime.event-retention.js'

const transactionContext = new AsyncLocalStorage<Prisma.TransactionClient>()

function runtimeDatabase() {
  return transactionContext.getStore() ?? prisma
}

// Event, turn/item, counters and projection folds commit as one batch.
// The context stays private to this repository across nested service calls.
export async function withRuntimeTransaction<T>(
  work: () => Promise<T>
): Promise<T> {
  if (transactionContext.getStore()) return work()
  return prisma.$transaction((tx) => transactionContext.run(tx, work), {
    timeout: 30000,
  })
}

export type RuntimeObserverRow = {
  id: string
  tenantId: string
  projectId: string | null
  /** The project the session was in before an authorised move. */
  movedFromProjectId?: string | null
  externalSessionId: string
  harnessKey: string
  harnessVersion: string | null
  adapterInstanceId: string
  capabilitiesJson: Prisma.InputJsonValue | null
  health: string
  lastHeartbeatAt: bigint | null
  lastRecognizedEventAt: bigint | null
  recognizedEventCount: number
  recognizedClassCounts: Prisma.InputJsonValue | null
  malformedEventCount: number
  startedAt: bigint
  stoppedAt: bigint | null
  createdAt: bigint
  updatedAt: bigint
}

/** Serialize native-session folds with takeover and hold revocation until commit. */
export async function lockIngestAuthority(
  tenantId: string,
  externalSessionId: string,
  observerId: string,
  credentialId: string,
  bindingId: string,
  now: bigint
): Promise<boolean> {
  const tx = transactionContext.getStore()
  if (!tx) throw new Error('Ingest authority requires a runtime transaction')
  // One statement, and always in this order. What they guard is read by the
  // next one, which sees everything committed before the locks were held.
  await tx.$executeRaw`SELECT
    pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${externalSessionId})),
    pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${observerId}))`
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT c.id FROM projects_runtime_observer_credentials c
    JOIN projects_runtime_observer_instances o ON o.id = c.observer_instance_id AND o.tenant_id = c.tenant_id
    JOIN projects_runtime_session_bindings b ON b.observer_instance_id = o.id AND b.tenant_id = o.tenant_id
    WHERE c.tenant_id = ${tenantId} AND c.id = ${credentialId}
      AND o.id = ${observerId} AND o.external_session_id = ${externalSessionId}
      AND b.id = ${bindingId} AND b.ended_at IS NULL
      AND o.stopped_at IS NULL AND c.revoked_at IS NULL AND c.expires_at > ${now}
    FOR SHARE OF c, o, b
  `
  return rows.length === 1
}

export type RuntimeObserverCredentialRow = {
  id: string
  tenantId: string
  observerInstanceId: string
  tokenHash: string
  scopes: Prisma.InputJsonValue | null
  expiresAt: bigint
  revokedAt: bigint | null
  createdAt: bigint
}

export type RuntimeSessionBindingRow = {
  id: string
  tenantId: string
  projectId: string | null
  externalSessionId: string
  harnessSessionId: string | null
  executionId: string | null
  bindingGeneration: number
  observerInstanceId: string
  machineId: string | null
  harnessVersion: string | null
  boundAt: bigint
  endedAt: bigint | null
}

export type RuntimeEventRow = {
  id: string
  tenantId: string
  projectId: string | null
  sourceEventId: string
  executionId: string | null
  externalSessionId: string
  bindingGeneration: number
  observerInstanceId: string
  kind: string
  occurredAt: bigint
  receivedAt: bigint
  source: string
  sourceEventName: string | null
  turnId: string | null
  parentEventId: string | null
  nativeItemId: string | null
  safeAttributesJson: Prisma.InputJsonValue | null
  omittedAttributes: Prisma.InputJsonValue | null
  credentialId: string
  sessionBindingId: string
  transportAuthVersion: number
}

export type ExecutionTurnRow = {
  id: string
  tenantId: string
  executionId: string | null
  externalSessionId: string
  bindingGeneration: number
  nativeTurnId: string | null
  startedAt: bigint
  endedAt: bigint | null
  stopReason: string | null
  provenance: string
}

export type ExecutionItemRow = {
  id: string
  tenantId: string
  executionId: string | null
  externalSessionId: string
  bindingGeneration: number
  nativeItemId: string | null
  turnId: string | null
  parentItemId: string | null
  kind: string
  title: string
  status: string
  startedAt: bigint
  endedAt: bigint | null
  durationMs: number | null
  safeAttributesJson: Prisma.InputJsonValue | null
  contentRef: string | null
  provenance: string
}

export type ModelCallRow = {
  itemId: string
  model: string | null
  tokensIn: number | null
  tokensOut: number | null
  tokensCached: number | null
  latencyMs: number | null
  costUsd: Prisma.Decimal | null
  statusCode: string | null
  retryOf: string | null
}

export type ExecutionRuntimeProjectionRow = {
  executionId: string
  tenantId: string
  observerHealth: string | null
  nativeSessionState: string | null
  runtimeActivity: string
  currentActivity: string | null
  currentActivityAt: bigint | null
  coverageJson: Prisma.InputJsonValue | null
  lastRuntimeEventAt: bigint | null
  lastMcpActivityAt: bigint | null
  quotaStateJson: Prisma.InputJsonValue | null
  openTurnId: string | null
  openTurnStartedAt: bigint | null
  approvalRequestedAt: bigint | null
  approvalDecidedAt: bigint | null
  quotaExhaustedAt: bigint | null
  updatedAt: bigint
}

function toJsonValue(value: unknown): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) return null
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return value
  if (Array.isArray(value)) return value.map(toJsonValue)
  if (typeof value === 'object') {
    const converted: Record<string, Prisma.InputJsonValue | null> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>))
      converted[key] = toJsonValue(entry)
    return converted
  }
  return null
}

function toInputJson(
  value: unknown
): Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue | undefined {
  if (value === undefined) return undefined
  if (value === null) return Prisma.DbNull
  return toJsonValue(value) ?? Prisma.DbNull
}

export async function findObserverBySession(
  tenantId: string,
  externalSessionId: string,
  harnessKey: string,
  adapterInstanceId?: string
): Promise<RuntimeObserverRow | null> {
  const row = await runtimeDatabase().runtimeObserverInstance.findFirst({
    where: {
      tenantId,
      harnessKey,
      externalSessionId,
      ...(adapterInstanceId === undefined
        ? { stoppedAt: null }
        : { adapterInstanceId }),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
  return row as RuntimeObserverRow | null
}

export async function retrieveObserver(
  tenantId: string,
  observerId: string
): Promise<RuntimeObserverRow | null> {
  const row = await runtimeDatabase().runtimeObserverInstance.findFirst({
    where: { tenantId, id: observerId },
  })
  return row as RuntimeObserverRow | null
}

/** One live observer owns one native session: ends every other one. */
async function stopSessionObservers(
  tx: Prisma.TransactionClient,
  session: Pick<
    RuntimeObserverRow,
    'tenantId' | 'harnessKey' | 'externalSessionId'
  >,
  timestamp: bigint
): Promise<void> {
  const { tenantId, harnessKey, externalSessionId } = session
  await tx.runtimeObserverCredential.updateMany({
    where: {
      tenantId,
      observer: { harnessKey, externalSessionId },
      revokedAt: null,
    },
    data: { revokedAt: timestamp },
  })
  await tx.runtimeObserverInstance.updateMany({
    where: { tenantId, harnessKey, externalSessionId, stoppedAt: null },
    data: { stoppedAt: timestamp, health: 'stopped', updatedAt: timestamp },
  })
}

export async function createObserver(
  data: Omit<
    RuntimeObserverRow,
    'capabilitiesJson' | 'recognizedClassCounts' | 'updatedAt'
  > & {
    capabilitiesJson?: unknown
    recognizedClassCounts?: unknown
    updatedAt: bigint
  }
): Promise<RuntimeObserverRow> {
  const row = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${data.tenantId}), hashtext(${data.externalSessionId}))`
    const existing = await tx.runtimeObserverInstance.findFirst({
      where: {
        tenantId: data.tenantId,
        harnessKey: data.harnessKey,
        externalSessionId: data.externalSessionId,
        stoppedAt: null,
      },
    })
    if (existing?.adapterInstanceId === data.adapterInstanceId) return existing
    await stopSessionObservers(tx, data, data.createdAt)
    return tx.runtimeObserverInstance.create({
      data: {
        ...data,
        capabilitiesJson: toInputJson(data.capabilitiesJson),
        recognizedClassCounts: toInputJson(data.recognizedClassCounts),
      },
    })
  })
  return row as RuntimeObserverRow
}

/**
 * Makes a stopped observer the live one of its session again. Its credentials
 * stay revoked; the caller mints a new one.
 */
export async function resumeObserver(
  observer: RuntimeObserverRow,
  data: {
    harnessVersion: string | null
    capabilitiesJson: unknown
    health: string
    updatedAt: bigint
  }
): Promise<RuntimeObserverRow | null> {
  const { tenantId, id, externalSessionId } = observer
  const row = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${externalSessionId}))`
    await stopSessionObservers(tx, observer, data.updatedAt)
    return tx.runtimeObserverInstance.update({
      where: { id, tenantId },
      data: {
        ...data,
        capabilitiesJson: toInputJson(data.capabilitiesJson),
        stoppedAt: null,
      },
    })
  })
  return row as RuntimeObserverRow | null
}

export type RuntimeObserverUpdate = {
  observerReportedStats?: unknown
  harnessVersion?: string | null
  capabilitiesJson?: unknown
  health?: string
  lastHeartbeatAt?: bigint | null
  lastRecognizedEventAt?: bigint | null
  recognizedEventCount?: number
  recognizedClassCounts?: unknown
  malformedEventCount?: number
  stoppedAt?: bigint | null
  updatedAt?: bigint
}

export async function updateObserver(
  tenantId: string,
  observerId: string,
  data: RuntimeObserverUpdate
): Promise<RuntimeObserverRow | null> {
  const {
    capabilitiesJson,
    recognizedClassCounts,
    observerReportedStats,
    ...rest
  } = data
  const row = await runtimeDatabase()
    .runtimeObserverInstance.update({
      where: { id: observerId, tenantId },
      data: {
        ...rest,
        ...(observerReportedStats !== undefined
          ? { observerReportedStats: toInputJson(observerReportedStats) }
          : {}),
        ...(capabilitiesJson !== undefined
          ? { capabilitiesJson: toInputJson(capabilitiesJson) }
          : {}),
        ...(recognizedClassCounts !== undefined
          ? { recognizedClassCounts: toInputJson(recognizedClassCounts) }
          : {}),
      },
    })
    .catch((error: unknown) => {
      if (isMissingRecord(error)) return null
      throw error
    })
  return row as RuntimeObserverRow | null
}

/** Prisma's answer to an update of a row that is not there. */
const isMissingRecord = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2025'

export type RecognizedEvents = Pick<
  RuntimeObserverRow,
  'recognizedEventCount' | 'recognizedClassCounts' | 'lastRecognizedEventAt'
>

/** Counts a batch of accepted events on their observer, in one write, and returns the new totals. */
export async function recordRecognizedEvents(
  tenantId: string,
  observerId: string,
  kinds: readonly string[],
  lastOccurredAt: bigint,
  receivedAt: bigint
): Promise<RecognizedEvents> {
  const counts: Record<string, number> = {}
  for (const kind of kinds) counts[kind] = (counts[kind] ?? 0) + 1
  const [totals] = await runtimeDatabase().$queryRaw<RecognizedEvents[]>`
    UPDATE projects_runtime_observer_instances
    SET recognized_event_count = recognized_event_count + ${kinds.length}::integer,
      recognized_class_counts = COALESCE(recognized_class_counts, '{}'::jsonb)
        || (
          SELECT jsonb_object_agg(added.key,
            COALESCE((recognized_class_counts ->> added.key)::integer, 0)
              + added.value::integer)
          FROM jsonb_each_text(${JSON.stringify(counts)}::jsonb) AS added
        ),
      last_recognized_event_at = GREATEST(last_recognized_event_at, ${lastOccurredAt}::bigint),
      updated_at = ${receivedAt}::bigint
    WHERE tenant_id = ${tenantId} AND id = ${observerId}
    RETURNING recognized_event_count AS "recognizedEventCount",
      recognized_class_counts AS "recognizedClassCounts",
      last_recognized_event_at AS "lastRecognizedEventAt"
  `
  return totals!
}

export async function recordMalformedEvent(
  tenantId: string,
  observerId: string
): Promise<void> {
  await runtimeDatabase().$executeRaw`
    UPDATE projects_runtime_observer_instances
    SET malformed_event_count = malformed_event_count + 1
    WHERE tenant_id = ${tenantId} AND id = ${observerId}
  `
}

export async function createObserverCredential(
  data: Omit<RuntimeObserverCredentialRow, 'scopes'> & {
    scopes?: unknown
  }
): Promise<RuntimeObserverCredentialRow> {
  const row = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${data.tenantId}), hashtext(${data.observerInstanceId}))`
    await tx.runtimeObserverCredential.updateMany({
      where: {
        tenantId: data.tenantId,
        observerInstanceId: data.observerInstanceId,
        revokedAt: null,
      },
      data: { revokedAt: data.createdAt },
    })
    return tx.runtimeObserverCredential.create({
      data: { ...data, scopes: toInputJson(data.scopes) },
    })
  })
  return row as RuntimeObserverCredentialRow
}

export async function findCredentialByHash(
  tenantId: string,
  tokenHash: string
): Promise<RuntimeObserverCredentialRow | null> {
  const row = await runtimeDatabase().runtimeObserverCredential.findUnique({
    where: { tenantId_tokenHash: { tenantId, tokenHash } },
  })
  return row as RuntimeObserverCredentialRow | null
}

export async function revokeObserverCredential(
  tenantId: string,
  credentialId: string,
  revokedAt: bigint
): Promise<boolean> {
  const result = await runtimeDatabase().runtimeObserverCredential.updateMany({
    where: { tenantId, id: credentialId, revokedAt: null },
    data: { revokedAt },
  })
  return result.count > 0
}

export async function findLatestBinding(
  tenantId: string,
  externalSessionId: string,
  harnessKey: string
): Promise<RuntimeSessionBindingRow | null> {
  const row = await runtimeDatabase().runtimeSessionBinding.findFirst({
    where: { tenantId, externalSessionId, observer: { harnessKey } },
    orderBy: { bindingGeneration: 'desc' },
  })
  return row as RuntimeSessionBindingRow | null
}

export async function findBindingByExecution(
  tenantId: string,
  executionId: string
): Promise<RuntimeSessionBindingRow | null> {
  const row = await runtimeDatabase().runtimeSessionBinding.findFirst({
    where: { tenantId, executionId },
    orderBy: { bindingGeneration: 'desc' },
  })
  return row as RuntimeSessionBindingRow | null
}

/** The execution that an observer works for, whatever happened to its session since. */
export async function findObservedExecution(
  tenantId: string,
  observerInstanceId: string
): Promise<string | null> {
  const row = await runtimeDatabase().runtimeSessionBinding.findFirst({
    where: { tenantId, observerInstanceId, executionId: { not: null } },
    orderBy: { bindingGeneration: 'desc' },
    select: { executionId: true },
  })
  return row?.executionId ?? null
}

export async function createBinding(
  data: Omit<RuntimeSessionBindingRow, 'endedAt'> & {
    endedAt?: bigint | null
  }
): Promise<RuntimeSessionBindingRow | null> {
  const row = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${data.tenantId}), hashtext(${data.externalSessionId}))`
    const observer = await tx.runtimeObserverInstance.findFirst({
      where: {
        id: data.observerInstanceId,
        tenantId: data.tenantId,
        stoppedAt: null,
      },
    })
    if (!observer) return null
    const active = await tx.runtimeSessionBinding.findFirst({
      where: {
        tenantId: data.tenantId,
        externalSessionId: data.externalSessionId,
        observer: { harnessKey: observer.harnessKey },
        endedAt: null,
      },
      orderBy: { bindingGeneration: 'desc' },
    })
    if (active?.observerInstanceId === data.observerInstanceId) {
      if (data.executionId === null || active.executionId === data.executionId)
        return active
      if (active.executionId !== null) return null
    }
    const latest = await tx.runtimeSessionBinding.findFirst({
      where: {
        tenantId: data.tenantId,
        externalSessionId: data.externalSessionId,
      },
      orderBy: { bindingGeneration: 'desc' },
    })
    if (active)
      await tx.runtimeSessionBinding.update({
        where: { id: active.id },
        data: { endedAt: data.boundAt },
      })
    return tx.runtimeSessionBinding.create({
      data: {
        ...data,
        bindingGeneration: latest ? latest.bindingGeneration + 1 : 0,
      },
    })
  })
  return row as RuntimeSessionBindingRow | null
}

export async function endBinding(
  tenantId: string,
  bindingId: string,
  endedAt: bigint
): Promise<void> {
  await runtimeDatabase().runtimeSessionBinding.updateMany({
    where: { tenantId, id: bindingId, endedAt: null },
    data: { endedAt },
  })
}

export async function updateBindingIdentity(
  tenantId: string,
  bindingId: string,
  machineId: string | null,
  harnessVersion: string | null
): Promise<void> {
  await runtimeDatabase().runtimeSessionBinding.updateMany({
    where: { tenantId, id: bindingId },
    data: { machineId, harnessVersion },
  })
}

/** The events already stored under any of the given source ids. */
export async function findEventsBySourceIds(
  tenantId: string,
  observerInstanceId: string,
  sourceEventIds: string[]
): Promise<RuntimeEventRow[]> {
  const where = {
    tenantId,
    observerInstanceId,
    sourceEventId: { in: sourceEventIds },
  }
  const rows = await runtimeDatabase().runtimeEvent.findMany({ where })
  // Most batches repeat nothing, and few of the repeats are archived.
  const archived = rows.some((row) => row.payloadArchivedAt !== null)
    ? await runtimeDatabase().runtimeEventPayloadArchive.findMany({ where })
    : []
  const payloads = new Map(archived.map((row) => [row.sourceEventId, row]))
  return rows.map((event) => ({
    ...event,
    ...runtimeEventPayload({
      ...event,
      archivedPayload: payloads.get(event.sourceEventId) ?? null,
    }),
  })) as RuntimeEventRow[]
}

export async function createEvents(
  events: (Omit<RuntimeEventRow, 'safeAttributesJson' | 'omittedAttributes'> & {
    safeAttributesJson?: unknown
    omittedAttributes?: unknown
  })[]
): Promise<RuntimeEventRow[]> {
  const rows = await runtimeDatabase().runtimeEvent.createManyAndReturn({
    data: events.map((event) => ({
      ...event,
      safeAttributesJson: toInputJson(event.safeAttributesJson),
      omittedAttributes: toInputJson(event.omittedAttributes),
    })),
  })
  return rows as RuntimeEventRow[]
}

export async function listUnboundEvents(
  tenantId: string,
  externalSessionId: string,
  bindingGeneration: number,
  limit = 500
): Promise<RuntimeEventRow[]> {
  const rows = await runtimeDatabase().runtimeEvent.findMany({
    where: {
      tenantId,
      externalSessionId,
      bindingGeneration,
      executionId: null,
    },
    orderBy: { occurredAt: 'asc' },
    take: limit,
  })
  return rows as RuntimeEventRow[]
}

export async function attachEventsToExecution(
  tenantId: string,
  externalSessionId: string,
  bindingGeneration: number,
  executionId: string,
  eventIds: string[]
): Promise<number> {
  const result = await runtimeDatabase().runtimeEvent.updateMany({
    where: {
      tenantId,
      externalSessionId,
      bindingGeneration,
      executionId: null,
      id: { in: eventIds },
    },
    data: { executionId },
  })
  return result.count
}

export async function findOpenTurn(
  tenantId: string,
  externalSessionId: string,
  bindingGeneration: number,
  nativeTurnId: string | null
): Promise<ExecutionTurnRow | null> {
  const row = await runtimeDatabase().executionTurn.findFirst({
    where: {
      tenantId,
      externalSessionId,
      bindingGeneration,
      nativeTurnId,
      endedAt: null,
    },
    orderBy: { startedAt: 'desc' },
  })
  return row as ExecutionTurnRow | null
}

/** The open turns of a native session under any of the given native ids, newest last. */
export async function listOpenTurns(
  tenantId: string,
  externalSessionId: string,
  bindingGeneration: number,
  nativeTurnIds: readonly (string | null)[]
): Promise<ExecutionTurnRow[]> {
  const named = nativeTurnIds.filter((id) => id !== null)
  return (await runtimeDatabase().executionTurn.findMany({
    where: {
      tenantId,
      externalSessionId,
      bindingGeneration,
      endedAt: null,
      OR: [
        ...(named.length ? [{ nativeTurnId: { in: named } }] : []),
        ...(named.length < nativeTurnIds.length
          ? [{ nativeTurnId: null }]
          : []),
      ],
    },
    orderBy: { startedAt: 'asc' },
  })) as ExecutionTurnRow[]
}

export async function createTurn(
  data: Omit<ExecutionTurnRow, 'endedAt' | 'stopReason'> & {
    endedAt?: bigint | null
    stopReason?: string | null
  }
): Promise<ExecutionTurnRow> {
  const row = await runtimeDatabase().executionTurn.create({ data })
  return row as ExecutionTurnRow
}

export async function closeTurn(
  tenantId: string,
  turnId: string,
  endedAt: bigint,
  stopReason: string | null
): Promise<void> {
  await runtimeDatabase().executionTurn.updateMany({
    where: { tenantId, id: turnId, endedAt: null },
    data: { endedAt, stopReason },
  })
}

export async function attachTurnsToExecution(
  tenantId: string,
  externalSessionId: string,
  bindingGeneration: number,
  executionId: string
): Promise<number> {
  const result = await runtimeDatabase().executionTurn.updateMany({
    where: {
      tenantId,
      externalSessionId,
      bindingGeneration,
      executionId: null,
    },
    data: { executionId },
  })
  return result.count
}

export type OpenItem = Pick<
  ExecutionItemRow,
  'id' | 'nativeItemId' | 'startedAt'
>

/** The open items of a native session under any of the given native ids, newest first. */
export async function listOpenItems(
  tenantId: string,
  externalSessionId: string,
  nativeItemIds: string[],
  bindingGeneration: number
): Promise<OpenItem[]> {
  return runtimeDatabase().executionItem.findMany({
    where: {
      tenantId,
      externalSessionId,
      nativeItemId: { in: nativeItemIds },
      bindingGeneration,
      endedAt: null,
    },
    orderBy: { startedAt: 'desc' },
    select: { id: true, nativeItemId: true, startedAt: true },
  })
}

export async function closeItems(
  tenantId: string,
  items: readonly { id: string; endedAt: bigint; status: string }[]
): Promise<void> {
  await runtimeDatabase().$executeRaw`
    UPDATE projects_execution_items item
    SET ended_at = closed.ended_at, status = closed.status
    FROM unnest(
      ${items.map((item) => item.id)}::text[],
      ${items.map((item) => item.endedAt)}::bigint[],
      ${items.map((item) => item.status)}::text[]
    ) AS closed(id, ended_at, status)
    WHERE item.tenant_id = ${tenantId} AND item.id = closed.id
      AND item.ended_at IS NULL
  `
}

export type NewItem = Omit<ExecutionItemRow, 'safeAttributesJson'> & {
  safeAttributesJson?: unknown
}

export async function createItems(items: readonly NewItem[]): Promise<void> {
  await runtimeDatabase().executionItem.createMany({
    data: items.map((item) => ({
      ...item,
      safeAttributesJson: toInputJson(item.safeAttributesJson),
    })),
  })
}

export async function attachItemsToExecution(
  tenantId: string,
  externalSessionId: string,
  bindingGeneration: number,
  executionId: string
): Promise<number> {
  const result = await runtimeDatabase().executionItem.updateMany({
    where: {
      tenantId,
      externalSessionId,
      bindingGeneration,
      executionId: null,
    },
    data: { executionId },
  })
  return result.count
}

export type NewModelCall = Omit<ModelCallRow, 'costUsd'> & {
  tenantId: string
  costUsd?: Prisma.Decimal | number | string | null
}

export async function createModelCalls(
  calls: readonly NewModelCall[]
): Promise<void> {
  await runtimeDatabase().modelCall.createMany({ data: [...calls] })
}

export async function retrieveProjection(
  tenantId: string,
  executionId: string
): Promise<ExecutionRuntimeProjectionRow | null> {
  const row = await runtimeDatabase().executionRuntimeProjection.findFirst({
    where: { tenantId, executionId },
  })
  return row as ExecutionRuntimeProjectionRow | null
}

export async function listProjectionsByExecutionIds(
  tenantId: string,
  executionIds: string[]
): Promise<ExecutionRuntimeProjectionRow[]> {
  if (executionIds.length === 0) return []
  const rows = await runtimeDatabase().executionRuntimeProjection.findMany({
    where: { tenantId, executionId: { in: executionIds } },
  })
  return rows as ExecutionRuntimeProjectionRow[]
}

export async function upsertProjection(
  data: Omit<
    ExecutionRuntimeProjectionRow,
    'coverageJson' | 'quotaStateJson'
  > & {
    coverageJson?: unknown
    quotaStateJson?: unknown
  }
): Promise<ExecutionRuntimeProjectionRow> {
  const { coverageJson, quotaStateJson, ...rest } = data
  const row = await runtimeDatabase().executionRuntimeProjection.upsert({
    where: { executionId: data.executionId },
    create: {
      ...rest,
      coverageJson: toInputJson(coverageJson),
      quotaStateJson: toInputJson(quotaStateJson),
    },
    update: {
      ...rest,
      coverageJson: toInputJson(coverageJson),
      quotaStateJson: toInputJson(quotaStateJson),
    },
  })
  return row as ExecutionRuntimeProjectionRow
}

export type TaskRuntimeRollupRow = {
  id: string
  tenantId: string
  runId: string
  taskId: string
  executionId: string | null
  computedAt: bigint
  windowStart: bigint | null
  windowEnd: bigint | null
  elapsedMs: bigint
  modelMs: bigint
  toolMs: bigint
  humanWaitMs: bigint
  quietMs: bigint
  toolCount: number
  failedTools: number
  editCount: number
  filesTouched: number
  tokensIn: number | null
  tokensOut: number | null
  derived: boolean
}

export type ExecutionItemWithCallRow = ExecutionItemRow & {
  modelCall: ModelCallRow | null
}

export async function listTurnsByExecution(
  tenantId: string,
  executionId: string
): Promise<ExecutionTurnRow[]> {
  const rows = await runtimeDatabase().executionTurn.findMany({
    where: { tenantId, executionId },
    orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
  })
  return rows as ExecutionTurnRow[]
}

export type ListItemsOptions = {
  turnId?: string
  kinds?: string[]
  limit?: number
  /** Opaque cursor from a previous page (`startedAt:id`). */
  cursor?: string
}

function parseItemCursor(cursor: string): {
  startedAt: bigint
  id: string
} | null {
  const separator = cursor.indexOf(':')
  if (separator <= 0) return null
  try {
    return {
      startedAt: BigInt(cursor.slice(0, separator)),
      id: cursor.slice(separator + 1),
    }
  } catch {
    return null
  }
}

export function itemCursorFor(row: ExecutionItemRow): string {
  return `${row.startedAt.toString()}:${row.id}`
}

export async function listItemsByExecution(
  tenantId: string,
  executionId: string,
  options: ListItemsOptions = {}
): Promise<ExecutionItemWithCallRow[]> {
  const limit = Math.min(Math.max(options.limit ?? 200, 1), 1001)
  const cursor =
    options.cursor !== undefined ? parseItemCursor(options.cursor) : null
  const rows = await runtimeDatabase().executionItem.findMany({
    where: {
      tenantId,
      executionId,
      ...(options.turnId !== undefined ? { turnId: options.turnId } : {}),
      ...(options.kinds !== undefined && options.kinds.length > 0
        ? { kind: { in: options.kinds } }
        : {}),
      ...(cursor !== null
        ? {
            OR: [
              { startedAt: { gt: cursor.startedAt } },
              {
                startedAt: cursor.startedAt,
                id: { gt: cursor.id },
              },
            ],
          }
        : {}),
    },
    include: { modelCall: true },
    orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
    take: limit,
  })
  return rows as ExecutionItemWithCallRow[]
}

export async function maxItemStartedAt(
  tenantId: string,
  executionIds: string[]
): Promise<bigint | null> {
  if (executionIds.length === 0) return null
  const row = await runtimeDatabase().executionItem.findFirst({
    where: { tenantId, executionId: { in: executionIds } },
    orderBy: { startedAt: 'desc' },
    select: { startedAt: true },
  })
  return row?.startedAt ?? null
}

export async function upsertTaskRollup(
  data: TaskRuntimeRollupRow
): Promise<TaskRuntimeRollupRow> {
  const { id, tenantId, runId, taskId, ...rest } = data
  const row = await runtimeDatabase().taskRuntimeRollup.upsert({
    where: {
      tenantId_runId_taskId: { tenantId, runId, taskId },
    },
    create: { id, tenantId, runId, taskId, ...rest },
    update: rest,
  })
  return row as TaskRuntimeRollupRow
}

export async function listTaskRollupsByRun(
  tenantId: string,
  runId: string
): Promise<TaskRuntimeRollupRow[]> {
  const rows = await runtimeDatabase().taskRuntimeRollup.findMany({
    where: { tenantId, runId },
    orderBy: [{ windowStart: 'asc' }, { taskId: 'asc' }],
  })
  return rows as TaskRuntimeRollupRow[]
}

/**
 * Advances Execution.lastServerActivityAt when work-evidence telemetry arrives
 * for a live (queued or running) execution whose stored timestamp is null or
 * more than 60s older. Telemetry for an ended execution stays a record and
 * never revives its liveness or its Run's recovery clock.
 */
export async function touchExecutionActivityIfStale(
  tenantId: string,
  executionId: string,
  occurredAt: bigint
): Promise<void> {
  const staleBefore = occurredAt - 60n
  await runtimeDatabase().execution.updateMany({
    where: {
      id: executionId,
      tenantId,
      status: { in: ['queued', 'running'] },
      OR: [
        { lastServerActivityAt: null },
        { lastServerActivityAt: { lt: staleBefore } },
      ],
    },
    data: { lastServerActivityAt: occurredAt },
  })
}
