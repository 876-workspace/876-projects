import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { readSections } from '../../db/json-sections.js'
import { generateId } from '../../platform/ids.js'

/** A reading is kept for 90 days; hourly aggregates for 12 months (D06). */
export const READING_RETENTION_SECONDS = 90 * 86_400
export const HOURLY_RETENTION_SECONDS = 365 * 86_400
/** The collection lease lasts 10 minutes; a collector renews it before each read (D02). */
export const COLLECTION_LEASE_SECONDS = 600
/** History is pruned at most once an hour per process. */
const PRUNE_INTERVAL_MS = 3_600_000

export type WindowValues = {
  state: string
  cleared: boolean
  usedPercent: number | null
  resetsAt: bigint | null
}

/** Percent moved a point or more, the state changed, or the reset moved. */
export function readingChanged(
  last:
    | (Omit<WindowValues, 'usedPercent'> & {
        usedPercent: number | Prisma.Decimal | null
      })
    | null,
  next: WindowValues
): boolean {
  if (!last) return true
  if (last.cleared !== next.cleared || last.state !== next.state) return true
  if (last.resetsAt !== next.resetsAt) return true
  if (last.usedPercent === null || next.usedPercent === null)
    return last.usedPercent !== next.usedPercent
  return new Prisma.Decimal(next.usedPercent)
    .minus(last.usedPercent)
    .abs()
    .greaterThanOrEqualTo(1)
}

export type WindowKey = {
  tenantId: string
  harnessKey: string
  accountRef: string
  bucket: string
  windowKind: string
  scopeModel: string | null
}

/**
 * Appends a history row when the window changed against its last history row.
 * Redelivery of the same observation is a no-op (unique on window and time).
 */
export async function recordReadingIfChanged(
  key: WindowKey,
  values: WindowValues & { observedAt: bigint; observedOnMachineId: string }
): Promise<boolean> {
  const scopeModel = key.scopeModel ?? ''
  const last = await prisma.agentLimitReading.findFirst({
    where: {
      tenantId: key.tenantId,
      harnessKey: key.harnessKey,
      accountRef: key.accountRef,
      bucket: key.bucket,
      windowKind: key.windowKind,
      scopeModel,
    },
    orderBy: { observedAt: 'desc' },
  })
  // An older observation never becomes the newest history row's successor.
  if (last && last.observedAt >= values.observedAt) return false
  if (!readingChanged(last, values)) return false
  const result = await prisma.agentLimitReading.createMany({
    data: [
      {
        id: generateId('limitReading'),
        tenantId: key.tenantId,
        observedOnMachineId: values.observedOnMachineId,
        harnessKey: key.harnessKey,
        accountRef: key.accountRef,
        bucket: key.bucket,
        windowKind: key.windowKind,
        scopeModel,
        state: values.state,
        cleared: values.cleared,
        usedPercent: values.usedPercent,
        resetsAt: values.resetsAt,
        observedAt: values.observedAt,
      },
    ],
    skipDuplicates: true,
  })
  return result.count > 0
}

/**
 * Folds readings older than 90 days into hourly rows, deletes them, then
 * deletes hourly rows older than 12 months. Safe to repeat: the fold upserts
 * by hour and a row is deleted only after it was folded.
 */
export async function pruneUsageHistory(now: bigint): Promise<{
  folded: number
  deleted: number
}> {
  const cutoff = now - BigInt(READING_RETENTION_SECONDS)
  const folded = await prisma.$executeRaw`
    INSERT INTO projects_agent_limit_hourly (
      tenant_id, harness_key, account_ref, bucket, window_kind, scope_model,
      hour_start, min_percent, max_percent, last_percent, last_state, readings)
    SELECT tenant_id, harness_key, account_ref, bucket, window_kind, scope_model,
      (observed_at / 3600) * 3600,
      MIN(used_percent), MAX(used_percent),
      (ARRAY_AGG(used_percent ORDER BY observed_at DESC))[1],
      (ARRAY_AGG(state ORDER BY observed_at DESC))[1],
      COUNT(*)
    FROM projects_agent_limit_readings
    WHERE observed_at < ${cutoff}
    GROUP BY tenant_id, harness_key, account_ref, bucket, window_kind, scope_model,
      (observed_at / 3600) * 3600
    ON CONFLICT (tenant_id, harness_key, account_ref, bucket, window_kind, scope_model, hour_start)
    DO UPDATE SET
      min_percent = LEAST(projects_agent_limit_hourly.min_percent, EXCLUDED.min_percent),
      max_percent = GREATEST(projects_agent_limit_hourly.max_percent, EXCLUDED.max_percent),
      readings = projects_agent_limit_hourly.readings + EXCLUDED.readings`
  const raw = await prisma.agentLimitReading.deleteMany({
    where: { observedAt: { lt: cutoff } },
  })
  const hourly = await prisma.agentLimitReadingHourly.deleteMany({
    where: { hourStart: { lt: now - BigInt(HOURLY_RETENTION_SECONDS) } },
  })
  return { folded, deleted: raw.count + hourly.count }
}

let lastPrune = 0
/** Runs the retention pass from the existing cleanup cycle, at most hourly. */
export async function pruneUsageHistoryIfDue(
  now: bigint,
  clock = Date.now()
): Promise<void> {
  if (clock - lastPrune < PRUNE_INTERVAL_MS) return
  lastPrune = clock
  await pruneUsageHistory(now).catch(() => {
    lastPrune = 0
  })
}

export type LeaseResult = {
  granted: string[]
  held: { accountRef: string; holderMachineId: string; expiresAt: number }[]
}

/**
 * One atomic upsert per account: the caller takes the lease when none exists,
 * it lapsed, or the caller already holds it (renewal). Otherwise the holder is
 * returned and the caller must not read the account.
 */
export async function acquireCollectionLeases(
  tenantId: string,
  machineId: string,
  accountRefs: string[],
  now: bigint
): Promise<LeaseResult> {
  const expiresAt = now + BigInt(COLLECTION_LEASE_SECONDS)
  const granted: string[] = []
  const held: LeaseResult['held'] = []
  for (const accountRef of [...new Set(accountRefs)]) {
    const rows = await prisma.$queryRaw<{ holder_machine_id: string }[]>(
      Prisma.sql`
      INSERT INTO projects_account_collection_leases
        (tenant_id, account_ref, holder_machine_id, acquired_at, expires_at)
      VALUES (${tenantId}, ${accountRef}, ${machineId}, ${now}, ${expiresAt})
      ON CONFLICT (tenant_id, account_ref) DO UPDATE SET
        holder_machine_id = EXCLUDED.holder_machine_id,
        acquired_at = CASE
          WHEN projects_account_collection_leases.holder_machine_id = EXCLUDED.holder_machine_id
          THEN projects_account_collection_leases.acquired_at
          ELSE EXCLUDED.acquired_at END,
        expires_at = EXCLUDED.expires_at
      WHERE projects_account_collection_leases.holder_machine_id = EXCLUDED.holder_machine_id
         OR projects_account_collection_leases.expires_at <= ${now}
      RETURNING holder_machine_id`
    )
    if (rows.length > 0) {
      granted.push(accountRef)
      continue
    }
    const current = await prisma.accountCollectionLease.findUnique({
      where: { tenantId_accountRef: { tenantId, accountRef } },
    })
    if (current)
      held.push({
        accountRef,
        holderMachineId: current.holderMachineId,
        expiresAt: Number(current.expiresAt),
      })
    // A lease that lapsed between the upsert and this read is simply granted next time.
  }
  return { granted, held }
}

/** Gives a lease back early (the reader finished or the machine is draining). */
export async function releaseCollectionLeases(
  tenantId: string,
  machineId: string,
  accountRefs: string[]
): Promise<number> {
  const result = await prisma.accountCollectionLease.deleteMany({
    where: {
      tenantId,
      holderMachineId: machineId,
      accountRef: { in: accountRefs },
    },
  })
  return result.count
}

/** The Usage page shows the last week of recorded changes, at most this many points per window. */
export const TREND_WINDOW_SECONDS = 7 * 86_400
export const TREND_MAX_POINTS = 40

export type AccountTrend = {
  history: {
    harnessKey: string
    bucket: string
    windowKind: string
    scopeModel: string | null
    points: [number, number | null][]
  }[]
  collector: { machineId: string; expiresAt: number } | null
}

type ReadingRecord = {
  accountRef: string
  harnessKey: string
  bucket: string
  windowKind: string
  scopeModel: string
  points: [number, number | null][]
}
type LeaseRecord = { accountRef: string; machineId: string; expiresAt: number }

/**
 * Recorded history and collection lease of the given accounts, in one read.
 * Only rows that exist are returned; nothing is interpolated. Of each series
 * only its newest points are loaded, however often a collector reported.
 */
export async function readAccountTrends(
  tenantId: string,
  accountRefs: string[],
  now: number
): Promise<Map<string, AccountTrend>> {
  const trends = new Map<string, AccountTrend>()
  if (accountRefs.length === 0) return trends
  const { series, leases } = await readSections<{
    series: ReadingRecord
    leases: LeaseRecord
  }>(prisma, {
    // Series keep the order in which the window first saw them.
    series: Prisma.sql`
      SELECT account_ref AS "accountRef", harness_key AS "harnessKey", bucket,
        window_kind AS "windowKind", scope_model AS "scopeModel",
        json_agg(json_build_array(observed_at, used_percent) ORDER BY observed_at) AS points
      FROM (
        SELECT account_ref, harness_key, bucket, window_kind, scope_model,
          observed_at, used_percent,
          row_number() OVER (PARTITION BY account_ref, harness_key, bucket,
            window_kind, scope_model ORDER BY observed_at DESC) AS age,
          min(observed_at) OVER (PARTITION BY account_ref, harness_key, bucket,
            window_kind, scope_model) AS first_at
        FROM projects_agent_limit_readings
        WHERE tenant_id = ${tenantId} AND account_ref = ANY(${accountRefs}::text[])
          AND observed_at >= ${BigInt(now - TREND_WINDOW_SECONDS)} AND NOT cleared
      ) readings
      WHERE age <= ${TREND_MAX_POINTS}
      GROUP BY account_ref, harness_key, bucket, window_kind, scope_model, first_at
      ORDER BY first_at, account_ref, harness_key, bucket, window_kind, scope_model`,
    leases: Prisma.sql`
      SELECT account_ref AS "accountRef", holder_machine_id AS "machineId",
        expires_at AS "expiresAt"
      FROM projects_account_collection_leases
      WHERE tenant_id = ${tenantId} AND account_ref = ANY(${accountRefs}::text[])
        AND expires_at > ${BigInt(now)}`,
  })
  const trendOf = (accountRef: string) => {
    const found = trends.get(accountRef)
    if (found) return found
    const created: AccountTrend = { history: [], collector: null }
    trends.set(accountRef, created)
    return created
  }
  for (const { accountRef, scopeModel, ...entry } of series)
    trendOf(accountRef).history.push({
      harnessKey: entry.harnessKey,
      bucket: entry.bucket,
      windowKind: entry.windowKind,
      scopeModel: scopeModel === '' ? null : scopeModel,
      points: entry.points,
    })
  for (const { accountRef, machineId, expiresAt } of leases)
    trendOf(accountRef).collector = { machineId, expiresAt }
  return trends
}
