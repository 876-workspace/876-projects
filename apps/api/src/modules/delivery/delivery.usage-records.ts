import type { ExecutionUsageInput } from '@876/projects/ai-execution-runtime'
import type { RecordUsageInput, RecordUsageResult } from '@876/projects'
import { recordUsageInputSchema } from '@876/projects'
import { formatNativeRef, parseNativeRef } from '@876/projects/agent-lineage'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { resolveCatalogModel } from '../ai-catalog/index.js'
import * as repository from './delivery.repository.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import { LEGACY_KEY_PREFIX } from './delivery.usage-completeness.js'
import {
  accountsByRef,
  fundingOf,
  launchFunding,
  type FundingAccount,
  type LaunchFunding,
} from './delivery.usage-funding.js'
import {
  executionServiceTier,
  type UsageRecordRow,
} from './delivery.usage-money.js'
import { checkBudgets } from './delivery.usage-budget.js'
import {
  finishUnchangedUsage,
  readExecutionRollup,
  recomputeExecutionUsage,
  type UsageReadUpdate,
} from './delivery.usage.js'

type UsageBatch = ReturnType<typeof recordUsageInputSchema.parse>
type ObservationInput = UsageBatch['observations'][number]
export type { UsageRecordRow }
type Tx = Prisma.TransactionClient

const WRITE_CHUNK = 500
const STORE_ATTEMPTS = 5

const COUNT_FIELDS = [
  'inputTokens',
  'cachedInputTokens',
  'cacheWrite5mTokens',
  'cacheWrite1hTokens',
  'outputTokens',
  'reasoningTokens',
  'webSearchRequests',
] as const satisfies readonly (keyof UsageRecordRow)[]

/** An execution that can own requests of a native session. */
export type SessionExecution = {
  id: string
  startedAt: bigint | null
  createdAt: bigint
}

/**
 * The execution that started last at or before the request; a request before
 * the first start belongs to the first. Equal starts go to the uploading
 * execution, else to the smallest id.
 */
export function ownerExecutionFor<T extends SessionExecution>(
  executions: readonly T[],
  observedAt: bigint,
  uploadingId: string
): T | null {
  const startOf = (execution: T) => execution.startedAt ?? execution.createdAt
  const winsTie = (a: T, b: T) =>
    a.id === uploadingId || (b.id !== uploadingId && a.id < b.id)
  let latest: T | null = null
  let first: T | null = null
  for (const execution of executions) {
    const start = startOf(execution)
    if (
      !first ||
      start < startOf(first) ||
      (start === startOf(first) && winsTie(execution, first))
    )
      first = execution
    if (start > observedAt) continue
    if (
      !latest ||
      start > startOf(latest) ||
      (start === startOf(latest) && winsTie(execution, latest))
    )
      latest = execution
  }
  return latest ?? first
}

/** True when the two readings can describe the same request of one session. */
function sameSession(a: UsageRecordRow, b: UsageRecordRow): boolean {
  return (
    a.nativeSessionId === null ||
    b.nativeSessionId === null ||
    a.nativeSessionId === b.nativeSessionId
  )
}

function larger(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return a ?? b
  return Math.max(a, b)
}

/**
 * The two cache write counts belong together. A reading that did not know the
 * split has the total as five-minute writes and no one-hour count, so one that
 * knows it replaces both: taking the larger of each would count them twice.
 */
function mergeCacheWrites(
  stored: UsageRecordRow,
  reading: UsageRecordRow,
  merge: (stored: number | null, reading: number | null) => number | null
): Pick<UsageRecordRow, 'cacheWrite5mTokens' | 'cacheWrite1hTokens'> {
  const knows = (row: UsageRecordRow) => row.cacheWrite1hTokens !== null
  const { cacheWrite5mTokens, cacheWrite1hTokens } =
    knows(stored) && !knows(reading) ? stored : reading
  if (knows(stored) !== knows(reading))
    return { cacheWrite5mTokens, cacheWrite1hTokens }
  return {
    cacheWrite5mTokens: merge(
      stored.cacheWrite5mTokens,
      reading.cacheWrite5mTokens
    ),
    cacheWrite1hTokens: merge(
      stored.cacheWrite1hTokens,
      reading.cacheWrite1hTokens
    ),
  }
}

/**
 * Two readings of one request. A partial count is always lower than the final
 * one, so the larger value is the later one; a re-read of the whole session
 * replaces the counts it knows. Telemetry only fills in who made a request:
 * the session file knows it better. `updateAssignments` is the rule in SQL.
 */
export function mergeUsageRecord(
  stored: UsageRecordRow,
  reading: UsageRecordRow,
  inScan: boolean
): UsageRecordRow {
  const isTelemetry = reading.source === 'telemetry'
  const origin = <K extends 'nativeAgentId' | 'querySource'>(field: K) =>
    isTelemetry
      ? (stored[field] ?? reading[field])
      : (reading[field] ?? stored[field])
  const merged: UsageRecordRow = {
    ...stored,
    executionId: reading.executionId,
    runId: reading.runId,
    projectId: reading.projectId,
    accountId: reading.accountId ?? stored.accountId,
    harnessKey: reading.harnessKey ?? stored.harnessKey,
    source: stored.source === 'transcript' ? stored.source : reading.source,
    grain: reading.grain,
    nativeSessionId: reading.nativeSessionId ?? stored.nativeSessionId,
    nativeAgentId: origin('nativeAgentId'),
    querySource: origin('querySource'),
    funding: reading.funding === 'unknown' ? stored.funding : reading.funding,
    speed: reading.speed ?? stored.speed,
    harnessEstimate: reading.harnessEstimate ?? stored.harnessEstimate,
    billedCost: reading.billedCost ?? stored.billedCost,
    billedCurrency: reading.billedCurrency ?? stored.billedCurrency,
    observedAt:
      reading.observedAt < stored.observedAt
        ? reading.observedAt
        : stored.observedAt,
  }
  if (reading.rawModel !== null && !(isTelemetry && stored.rawModel !== null)) {
    merged.rawModel = reading.rawModel
    merged.modelKey = reading.modelKey
  }
  const merge = inScan
    ? (before: number | null, now: number | null) => now ?? before
    : larger
  for (const field of COUNT_FIELDS)
    merged[field] = merge(stored[field], reading[field])
  return { ...merged, ...mergeCacheWrites(stored, reading, merge) }
}

function isSameRecord(a: UsageRecordRow, b: UsageRecordRow): boolean {
  return (Object.keys(a) as (keyof UsageRecordRow)[]).every((key) => {
    if (key === 'scanId' || key === 'updatedAt') return true
    const left = a[key]
    const right = b[key]
    return Prisma.Decimal.isDecimal(left) && Prisma.Decimal.isDecimal(right)
      ? left.equals(right)
      : left === right
  })
}

/** Column, Postgres type and field of every value that a write carries. */
const COLUMNS = [
  ['id', 'text', 'id'],
  ['tenant_id', 'text', 'tenantId'],
  ['execution_id', 'text', 'executionId'],
  ['run_id', 'text', 'runId'],
  ['project_id', 'text', 'projectId'],
  ['account_id', 'text', 'accountId'],
  ['harness_key', 'text', 'harnessKey'],
  ['model_key', 'text', 'modelKey'],
  ['raw_model', 'text', 'rawModel'],
  ['request_key', 'text', 'requestKey'],
  ['source', 'text', 'source'],
  ['grain', 'text', 'grain'],
  ['native_session_id', 'text', 'nativeSessionId'],
  ['native_agent_id', 'text', 'nativeAgentId'],
  ['query_source', 'text', 'querySource'],
  ['funding', 'text', 'funding'],
  ['input_tokens', 'integer', 'inputTokens'],
  ['cached_input_tokens', 'integer', 'cachedInputTokens'],
  ['cache_write_5m_tokens', 'integer', 'cacheWrite5mTokens'],
  ['cache_write_1h_tokens', 'integer', 'cacheWrite1hTokens'],
  ['output_tokens', 'integer', 'outputTokens'],
  ['reasoning_tokens', 'integer', 'reasoningTokens'],
  ['web_search_requests', 'integer', 'webSearchRequests'],
  ['speed', 'text', 'speed'],
  ['harness_estimate', 'numeric', 'harnessEstimate'],
  ['billed_cost', 'numeric', 'billedCost'],
  ['billed_currency', 'text', 'billedCurrency'],
  ['scan_id', 'text', 'scanId'],
  ['observed_at', 'bigint', 'observedAt'],
  ['created_at', 'bigint', 'createdAt'],
  ['updated_at', 'bigint', 'updatedAt'],
] as const satisfies readonly (readonly [
  string,
  string,
  keyof UsageRecordRow,
])[]

const COUNT_FIELD_SET: ReadonlySet<string> = new Set(COUNT_FIELDS)
const KEPT_ON_UPDATE: ReadonlySet<string> = new Set([
  'id',
  'tenantId',
  'requestKey',
  'createdAt',
])
const NULLABLE_LATEST: ReadonlySet<string> = new Set([
  'accountId',
  'harnessKey',
  'nativeSessionId',
  'speed',
  'harnessEstimate',
  'billedCost',
  'billedCurrency',
  'scanId',
])
const CACHE_WRITES: ReadonlySet<string> = new Set([
  'cacheWrite5mTokens',
  'cacheWrite1hTokens',
])
const COLUMN_LIST = Prisma.raw(COLUMNS.map(([name]) => name).join(', '))
const RECORD_TYPE = Prisma.raw(
  COLUMNS.map(([name, type]) => `${name} ${type}`).join(', ')
)

/** The merge rule in SQL: it reads the committed row, whoever wrote it. */
function updateAssignments(inScan: boolean): Prisma.Sql {
  return Prisma.raw(
    COLUMNS.filter(([, , field]) => !KEPT_ON_UPDATE.has(field))
      .map(([name, , field]) => {
        const next = `excluded.${name}`
        const stored = `t.${name}`
        const count = inScan
          ? `COALESCE(${next}, ${stored})`
          : `GREATEST(${stored}, ${next})`
        if (CACHE_WRITES.has(field))
          return `${name} = CASE
            WHEN t.cache_write_1h_tokens IS NOT NULL AND excluded.cache_write_1h_tokens IS NULL THEN ${stored}
            WHEN t.cache_write_1h_tokens IS NULL AND excluded.cache_write_1h_tokens IS NOT NULL THEN ${next}
            ELSE ${count} END`
        if (COUNT_FIELD_SET.has(field)) return `${name} = ${count}`
        if (field === 'modelKey' || field === 'rawModel')
          return `${name} = CASE WHEN excluded.source = 'telemetry' AND t.raw_model IS NOT NULL THEN ${stored} ELSE ${next} END`
        if (field === 'nativeAgentId' || field === 'querySource')
          return `${name} = CASE WHEN excluded.source = 'telemetry' THEN COALESCE(${stored}, ${next}) ELSE COALESCE(${next}, ${stored}) END`
        if (field === 'observedAt') return `${name} = LEAST(${stored}, ${next})`
        if (field === 'source')
          return `${name} = CASE WHEN ${stored} = 'transcript' THEN ${stored} ELSE ${next} END`
        if (field === 'funding')
          return `${name} = CASE WHEN ${next} = 'unknown' THEN ${stored} ELSE ${next} END`
        if (NULLABLE_LATEST.has(field))
          return `${name} = COALESCE(${next}, ${stored})`
        return `${name} = ${next}`
      })
      .join(', ')
  )
}

/**
 * Writes the rows and returns the keys that were new to the table. A row that
 * another session owns is left alone and is not returned.
 */
async function upsertRecords(
  tx: Tx,
  rows: UsageRecordRow[],
  inScan: boolean
): Promise<Map<string, boolean>> {
  const written = new Map<string, boolean>()
  // One order for every upload, so that two of them cannot wait for each other.
  const ordered = [...rows].sort((a, b) =>
    a.requestKey < b.requestKey ? -1 : 1
  )
  for (let i = 0; i < ordered.length; i += WRITE_CHUNK) {
    const chunk = ordered.slice(i, i + WRITE_CHUNK).map((row) =>
      Object.fromEntries(
        COLUMNS.map(([name, , field]) => {
          const value = row[field]
          return [
            name,
            typeof value === 'bigint' || Prisma.Decimal.isDecimal(value)
              ? value.toString()
              : value,
          ]
        })
      )
    )
    const result = await tx.$queryRaw<
      { request_key: string; inserted: boolean }[]
    >(Prisma.sql`
      INSERT INTO projects_usage_observations AS t (${COLUMN_LIST})
      SELECT ${COLUMN_LIST}
      FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS r(${RECORD_TYPE})
      ORDER BY request_key
      ON CONFLICT (tenant_id, request_key) DO UPDATE
      SET ${updateAssignments(inScan)}
      WHERE t.native_session_id IS NULL
        OR excluded.native_session_id IS NULL
        OR t.native_session_id = excluded.native_session_id
      RETURNING t.request_key, (t.xmax = 0) AS inserted`)
    for (const row of result) written.set(row.request_key, row.inserted)
  }
  return written
}

/** Another upload stored the same request between our read and our write. */
class ConcurrentUsageWrite extends Error {}

type OwnerExecution = SessionExecution & {
  runId: string
  projectId: string | null
  finishedAt: bigint | null
  harnessKey: string | null
  modelKey: string | null
  rawModelIdentifier: string | null
  /** The launch asked for the fast tier. */
  speed: 'fast' | null
}

const OWNER_SELECT = {
  id: true,
  runId: true,
  startedAt: true,
  createdAt: true,
  finishedAt: true,
  harnessKey: true,
  modelKey: true,
  rawModelIdentifier: true,
  runtimeConfiguration: true,
  nativeRef: true,
  run: { select: { projectId: true } },
} satisfies Prisma.ExecutionSelect

function toOwner({
  run,
  runtimeConfiguration,
  ...execution
}: Prisma.ExecutionGetPayload<{ select: typeof OWNER_SELECT }>) {
  return {
    ...execution,
    projectId: run.projectId,
    speed: executionServiceTier(runtimeConfiguration),
  }
}

/**
 * The executions of the tenant that ran the same main native session as the
 * uploading one. A child execution (`tool:session#agent`) is not among them:
 * its requests are records of the parent's session.
 */
async function sessionExecutions(
  tenantId: string,
  uploading: OwnerExecution & { nativeRef: string | null }
): Promise<OwnerExecution[]> {
  const ref = uploading.nativeRef ? parseNativeRef(uploading.nativeRef) : null
  if (!ref) return [uploading]
  const rows = await prisma.execution.findMany({
    where: {
      tenantId,
      nativeRef: formatNativeRef({
        harness: ref.harness,
        nativeSessionId: ref.nativeSessionId,
      }),
    },
    select: OWNER_SELECT,
  })
  return rows.length > 0 ? rows.map(toOwner) : [uploading]
}

/** Checks write access to a project once per project. */
function accessCheck(
  canWriteProject: (projectId: string) => Promise<boolean>,
  allowedProjectId: string | null
) {
  const known = new Map<string | null, Promise<boolean>>([
    [allowedProjectId, Promise.resolve(true)],
  ])
  return (projectId: string | null) => {
    let answer = known.get(projectId)
    if (!answer) {
      answer =
        projectId === null ? Promise.resolve(false) : canWriteProject(projectId)
      known.set(projectId, answer)
    }
    return answer
  }
}

async function catalogKeys(
  tenantId: string,
  harnessKey: string | null,
  rawModels: Iterable<string>
): Promise<Map<string, string | null>> {
  const keys = new Map<string, string | null>()
  for (const raw of new Set(rawModels)) {
    const catalog = await resolveCatalogModel({
      tenantId,
      rawModelIdentifier: raw,
      harnessKey,
      recordObservation: false,
      matchPrefixedId: false,
    })
    keys.set(raw, catalog.canonicalModelKey)
  }
  return keys
}

/** Payments that a provider can send a bill for. */
const BILLED_FUNDING: ReadonlySet<string> = new Set([
  'gateway',
  'api',
  'credits',
])

/** A bill counts only from a tool's live output, for a request that is paid per use. */
function acceptedBill(o: ObservationInput, funding: string) {
  if (
    o.billedCost === undefined ||
    !BILLED_FUNDING.has(funding) ||
    (o.source !== 'harness-output' && o.source !== 'telemetry')
  )
    return { billedCost: null, billedCurrency: null }
  return {
    billedCost: new Prisma.Decimal(o.billedCost),
    billedCurrency: o.billedCurrency ?? 'USD',
  }
}

const decimalOrNull = (value: number | undefined) =>
  value === undefined ? null : new Prisma.Decimal(value)

async function readingRows(input: {
  tenantId: string
  uploading: OwnerExecution
  /** Every execution of the session, also those the caller may not write to. */
  candidates: OwnerExecution[]
  writable: ReadonlySet<string>
  observations: ObservationInput[]
  scanId: string | null
}): Promise<UsageRecordRow[]> {
  const { tenantId, uploading, observations } = input
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const models = await catalogKeys(
    tenantId,
    uploading.harnessKey,
    observations.flatMap((o) => (o.rawModel ? [o.rawModel] : []))
  )
  const owners = observations.map((o) => {
    const owner = ownerExecutionFor(
      input.candidates,
      toDbUnixSeconds(o.observedAt),
      uploading.id
    )
    return owner && input.writable.has(owner.id) ? owner : uploading
  })
  const [accounts, launches] = await Promise.all([
    accountsByRef(
      tenantId,
      observations.flatMap((o) => o.accountRef ?? [])
    ),
    launchFunding(tenantId, [...new Set(owners.map(({ id }) => id))]),
  ])
  return observations.map((o, index) => {
    const observedAt = toDbUnixSeconds(o.observedAt)
    const owner = owners[index]!
    const launch = launches.get(owner.id)
    const read = o.accountRef ? (accounts.get(o.accountRef) ?? null) : null
    // The reader knows the account of the launch that it reads for. An earlier
    // execution of the same session can have run on another one.
    const account: FundingAccount | null =
      owner.id === uploading.id
        ? (read ?? launch?.account ?? null)
        : (launch?.account ?? null)
    const funding = fundingOf({
      claimed: o.funding,
      rawModel: o.rawModel ?? owner.rawModelIdentifier,
      route: launch?.route ?? null,
      account,
      observedAt,
    })
    return {
      id: generateId('usageObservation'),
      tenantId,
      executionId: owner.id,
      runId: owner.runId,
      projectId: owner.projectId,
      accountId: account?.id ?? null,
      harnessKey: o.harnessKey ?? uploading.harnessKey,
      modelKey: o.rawModel ? (models.get(o.rawModel) ?? null) : null,
      rawModel: o.rawModel ?? null,
      requestKey: o.requestKey,
      source: o.source,
      grain: o.grain,
      nativeSessionId: o.nativeSessionId ?? null,
      nativeAgentId: o.nativeAgentId ?? null,
      querySource: o.querySource ?? null,
      funding,
      inputTokens: o.inputTokens,
      cachedInputTokens: o.cachedInputTokens,
      cacheWrite5mTokens: o.cacheWrite5mTokens,
      cacheWrite1hTokens: o.cacheWrite1hTokens,
      outputTokens: o.outputTokens,
      reasoningTokens: o.reasoningTokens,
      webSearchRequests: o.webSearchRequests,
      // A tool that does not write its tier runs on the one the launch chose.
      speed: o.speed ?? owner.speed,
      harnessEstimate: decimalOrNull(o.harnessEstimate),
      ...acceptedBill(o, funding),
      scanId: input.scanId,
      observedAt,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
  })
}

/** Locks the executions in one order; every writer of their usage does the same. */
export async function lockExecutions(tx: Tx, tenantId: string, ids: string[]) {
  await tx.$queryRaw`
    SELECT id FROM projects_executions
    WHERE tenant_id = ${tenantId} AND id = ANY(${ids}::text[])
    ORDER BY id FOR UPDATE`
}

type StoredBatch = {
  inserted: number
  updated: number
  unchanged: number
  conflicts: number
  removed: number
  /** Executions that gained, lost or changed a record. */
  changedExecutionIds: Set<string>
  /** Their projects, for the budget check. */
  changedProjectIds: Set<string | null>
}

/**
 * Stores one batch of readings. Requests that are already known are merged,
 * requests of another session are left alone, and a finished re-read removes
 * what it no longer found.
 */
async function storeRows(
  tx: Tx,
  input: {
    tenantId: string
    uploading: OwnerExecution
    ownerIds: string[]
    rows: UsageRecordRow[]
    /** Executions that already hold one of the requests. */
    storedExecutionIds: string[]
    scan: UsageBatch['scan']
    executionModel: { rawModel: string | null; modelKey: string | null }
    canWrite: (projectId: string | null) => Promise<boolean>
  }
): Promise<StoredBatch> {
  const { tenantId, scan } = input
  const inScan = scan !== undefined
  const result: StoredBatch = {
    inserted: 0,
    updated: 0,
    unchanged: 0,
    conflicts: 0,
    removed: 0,
    changedExecutionIds: new Set(),
    changedProjectIds: new Set(),
  }
  const changed = (row: Pick<UsageRecordRow, 'executionId' | 'projectId'>) => {
    result.changedExecutionIds.add(row.executionId)
    result.changedProjectIds.add(row.projectId)
  }

  // The same request can arrive twice in one batch.
  const readings = new Map<string, UsageRecordRow>()
  for (const row of input.rows) {
    const earlier = readings.get(row.requestKey)
    if (!earlier) readings.set(row.requestKey, row)
    else if (sameSession(earlier, row))
      readings.set(row.requestKey, mergeUsageRecord(earlier, row, false))
    else result.conflicts += 1
  }

  const where = { tenantId, requestKey: { in: [...readings.keys()] } }
  const ownerIds = input.ownerIds
  const locked = new Set([
    input.uploading.id,
    ...ownerIds,
    ...input.storedExecutionIds,
  ])
  await lockExecutions(tx, tenantId, [...locked])
  const existingRows = await tx.usageObservation.findMany({ where })
  // Stored or moved since we looked: its execution is not locked, so look again.
  if (existingRows.some((row) => !locked.has(row.executionId)))
    throw new ConcurrentUsageWrite()
  const stored = new Map(existingRows.map((row) => [row.requestKey, row]))

  const writes: UsageRecordRow[] = []
  const seenAgain: string[] = []
  for (const reading of readings.values()) {
    const existing = stored.get(reading.requestKey)
    if (!existing) {
      writes.push(
        reading.rawModel === null
          ? { ...reading, ...input.executionModel }
          : reading
      )
      continue
    }
    if (
      !sameSession(existing, reading) ||
      !(await input.canWrite(existing.projectId))
    ) {
      result.conflicts += 1
      continue
    }
    const merged = mergeUsageRecord(existing, reading, inScan)
    if (isSameRecord(existing, merged)) {
      result.unchanged += 1
      if (scan && existing.scanId !== scan.id) seenAgain.push(existing.id)
      continue
    }
    result.updated += 1
    changed(existing)
    changed(merged)
    writes.push({
      ...merged,
      scanId: reading.scanId ?? existing.scanId,
      updatedAt: reading.updatedAt,
    })
  }

  const written = await upsertRecords(tx, writes, inScan)
  for (const row of writes) {
    if (stored.has(row.requestKey)) continue
    // The row was not there under our locks, and now it is: read it and merge.
    if (written.get(row.requestKey) !== true) throw new ConcurrentUsageWrite()
    result.inserted += 1
    changed(row)
  }

  if (scan && seenAgain.length > 0)
    await tx.usageObservation.updateMany({
      where: { tenantId, id: { in: seenAgain } },
      data: { scanId: scan.id },
    })
  if (scan?.done) {
    const removed = await removeUnseen(tx, tenantId, scan, [
      ...new Set([input.uploading.id, ...ownerIds]),
    ])
    result.removed = removed.length
    for (const row of removed) changed(row)
  }
  return result
}

/**
 * Removes what a finished re-read did not find: the session's other records,
 * except background requests that only telemetry knows, and the records that
 * the earlier reader stored for this session.
 */
async function removeUnseen(
  tx: Tx,
  tenantId: string,
  scan: NonNullable<UsageBatch['scan']>,
  executionIds: string[]
) {
  const kept = await tx.usageObservation.findFirst({
    where: { tenantId, scanId: scan.id },
    select: { id: true },
  })
  if (!kept) return []
  const rows = await tx.$queryRaw<
    { execution_id: string; project_id: string | null }[]
  >`
    DELETE FROM projects_usage_observations
    WHERE tenant_id = ${tenantId}
      AND execution_id = ANY(${executionIds}::text[])
      AND (
        (native_session_id = ${scan.nativeSessionId}
          AND scan_id IS DISTINCT FROM ${scan.id}
          AND NOT (source = 'telemetry'
            AND query_source IS NOT DISTINCT FROM 'background'))
        OR (starts_with(request_key, ${LEGACY_KEY_PREFIX})
          AND strpos(request_key, ${`:${scan.nativeSessionId}:`}) > 0)
      )
    RETURNING execution_id, project_id`
  return rows.map((row) => ({
    executionId: row.execution_id,
    projectId: row.project_id,
  }))
}

export type RecordUsageOptions = {
  /** Whether the caller may write to another project than the uploading execution's. */
  canWriteProject?: (projectId: string) => Promise<boolean>
}

/** Stores what a reader found for the session of one execution. */
export async function recordUsage(
  organizationId: string,
  executionId: string,
  body: RecordUsageInput,
  options: RecordUsageOptions = {}
): Promise<ServiceResult<RecordUsageResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const tenantId = tenant.data.id
  const batch = recordUsageInputSchema.parse(body)
  const found = await prisma.execution.findFirst({
    where: { tenantId, id: executionId },
    select: OWNER_SELECT,
  })
  if (!found)
    return { data: null, error: getError('projects/execution-not-found') }
  const uploading = toOwner(found)

  const canWrite = accessCheck(
    options.canWriteProject ?? (async () => false),
    uploading.projectId
  )
  const candidates = await sessionExecutions(tenantId, uploading)
  const owners: OwnerExecution[] = []
  for (const execution of candidates)
    if (await canWrite(execution.projectId)) owners.push(execution)

  const executionRawModel = uploading.rawModelIdentifier ?? uploading.modelKey
  const needsExecutionModel =
    executionRawModel !== null && batch.observations.some((o) => !o.rawModel)
  const executionModel = {
    rawModel: executionRawModel,
    modelKey: needsExecutionModel
      ? ((
          await catalogKeys(tenantId, uploading.harnessKey, [executionRawModel])
        ).get(executionRawModel) ?? null)
      : null,
  }
  const finished = batch.final === true || batch.fileMissing === true
  // Telemetry can arrive after the last read; it does not open the session again.
  const reopened =
    !finished &&
    !batch.scan &&
    batch.observations.some((o) => o.source !== 'telemetry')
  const fileFound = batch.observations.some((o) => o.source === 'transcript')

  const rows = await readingRows({
    tenantId,
    uploading,
    candidates,
    writable: new Set(owners.map((owner) => owner.id)),
    observations: batch.observations,
    scanId: batch.scan?.id ?? null,
  })
  const store = async () => {
    const holders = await prisma.usageObservation.findMany({
      where: {
        tenantId,
        requestKey: { in: rows.map((row) => row.requestKey) },
      },
      distinct: ['executionId'],
      select: { executionId: true, projectId: true },
    })
    // Answered here, because a transaction must not wait for another connection.
    for (const holder of holders) await canWrite(holder.projectId)
    return prisma.$transaction(
      async (tx) => {
        const stored = await storeRows(tx, {
          tenantId,
          uploading,
          ownerIds:
            finished || batch.scan?.done
              ? owners.map((owner) => owner.id)
              : rows.map((row) => row.executionId),
          rows,
          storedExecutionIds: holders.map((holder) => holder.executionId),
          scan: batch.scan,
          executionModel,
          canWrite,
        })
        const updates = new Map<string, UsageReadUpdate>(
          [...stored.changedExecutionIds].map((id) => [
            id,
            reopened ? { read: 'open' } : {},
          ])
        )
        // The read covered the whole session, so every ended execution of it is done.
        if (finished)
          for (const owner of owners)
            if (owner.finishedAt !== null)
              updates.set(owner.id, { read: 'finished' })
        if (
          finished ||
          batch.harnessTotalTokens !== undefined ||
          updates.has(uploading.id)
        )
          updates.set(uploading.id, {
            ...updates.get(uploading.id),
            ...(finished ? { read: 'finished' as const } : {}),
            ...(batch.fileMissing
              ? { fileMissing: true }
              : fileFound
                ? { fileMissing: false }
                : {}),
            ...(batch.harnessTotalTokens !== undefined
              ? { harnessTotalTokens: batch.harnessTotalTokens }
              : {}),
          })
        // For unchanged totals with only the running flag to clear, finishing
        // the read changes neither pricing nor daily rows. A harness total
        // still needs comparison against the newly scanned session.
        if (finished && updates.size > 1) {
          const ids = [...updates.keys()].filter(
            (id) => id !== uploading.id && !stored.changedExecutionIds.has(id)
          )
          const closed = await finishUnchangedUsage(tenantId, ids, tx)
          for (const row of closed) updates.delete(row.executionId)
        }
        for (const id of [...updates.keys()].sort())
          await recomputeExecutionUsage(tenantId, id, updates.get(id), tx)
        return stored
      },
      { timeout: 30_000, maxWait: 10_000 }
    )
  }

  let stored: StoredBatch
  for (let attempt = 1; ; attempt += 1)
    try {
      stored = await store()
      break
    } catch (error) {
      if (!(error instanceof ConcurrentUsageWrite) || attempt >= STORE_ATTEMPTS)
        throw error
    }

  if (stored.changedExecutionIds.size > 0)
    await checkBudgets(organizationId, tenantId, stored.changedProjectIds)
  const rollup = await readExecutionRollup(tenantId, executionId)
  const { inserted, updated, unchanged, conflicts, removed } = stored
  return {
    data: { inserted, updated, unchanged, conflicts, removed, rollup },
    error: null,
  }
}

/**
 * Finds the account and payment of records that were stored without them.
 * Returns how many it changes; the caller adds the execution up again.
 */
export async function assignMissingFunding(
  tenantId: string,
  executionId: string,
  apply: boolean
): Promise<number> {
  const rows = await prisma.usageObservation.findMany({
    where: { tenantId, executionId, accountId: null, funding: 'unknown' },
    select: { id: true, rawModel: true, observedAt: true },
  })
  if (rows.length === 0) return 0
  const launch: LaunchFunding | undefined = (
    await launchFunding(tenantId, [executionId])
  ).get(executionId)
  if (!launch) return 0
  const byFunding = new Map<string, string[]>()
  for (const row of rows) {
    const funding = fundingOf({ ...launch, ...row })
    const ids = byFunding.get(funding)
    if (ids) ids.push(row.id)
    else byFunding.set(funding, [row.id])
  }
  let changed = 0
  for (const [funding, ids] of byFunding) {
    if (funding === 'unknown' && !launch.account) continue
    changed += ids.length
    if (!apply) continue
    await prisma.usageObservation.updateMany({
      where: { tenantId, id: { in: ids }, accountId: null, funding: 'unknown' },
      data: { funding, accountId: launch.account?.id ?? null },
    })
  }
  return changed
}

/**
 * An agent's own report is one replaceable record per execution. A later
 * report fills or replaces only the counts it has. The agent cannot know what
 * was billed, so its cost is an estimate.
 */
export async function recordClientUsage(
  tenantId: string,
  executionId: string,
  usage: ExecutionUsageInput
): Promise<void> {
  const found = await prisma.execution.findFirst({
    where: { tenantId, id: executionId },
    select: OWNER_SELECT,
  })
  if (!found) return
  const execution = toOwner(found)
  const rawModel = execution.rawModelIdentifier ?? execution.modelKey
  const models = await catalogKeys(
    tenantId,
    execution.harnessKey,
    rawModel ? [rawModel] : []
  )
  const requestKey = `client:${executionId}`
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const launch = (await launchFunding(tenantId, [executionId])).get(executionId)
  const paid = {
    accountId: launch?.account?.id ?? null,
    funding: fundingOf({
      rawModel,
      route: launch?.route ?? null,
      account: launch?.account ?? null,
      observedAt: timestamp,
    }),
  }
  await prisma.$transaction(async (tx) => {
    await lockExecutions(tx, tenantId, [executionId])
    const reported = {
      inputTokens: usage.inputTokens,
      cachedInputTokens: usage.cachedInputTokens ?? usage.cacheReads,
      cacheWrite5mTokens: usage.cacheWrites,
      outputTokens: usage.outputTokens,
      reasoningTokens: usage.reasoningTokens,
      harnessEstimate: usage.costEstimate,
    }
    await tx.usageObservation.upsert({
      where: { tenantId_requestKey: { tenantId, requestKey } },
      create: {
        id: generateId('usageObservation'),
        tenantId,
        executionId,
        runId: execution.runId,
        projectId: execution.projectId,
        harnessKey: execution.harnessKey,
        rawModel,
        modelKey: rawModel ? (models.get(rawModel) ?? null) : null,
        requestKey,
        source: 'self-report',
        grain: 'session-total',
        ...reported,
        ...paid,
        observedAt: timestamp,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      update: {
        ...reported,
        ...paid,
        observedAt: timestamp,
        updatedAt: timestamp,
      },
    })
    await recomputeExecutionUsage(
      tenantId,
      executionId,
      { durationMs: usage.durationMs },
      tx
    )
  })
}
