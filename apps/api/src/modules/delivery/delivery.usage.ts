import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { resolveCatalogModel } from '../ai-catalog/index.js'
import { resolveForProject } from '../preferences/index.js'
import { produceBudgetWarningNotice } from './delivery.notice-service.js'
import { listAccounts } from './delivery.accounts-repository.js'
import { buildUsageAccountLimits } from './delivery.quota-windows.js'
import {
  canSee,
  hiddenAccountRefs,
  type FleetViewer,
} from './delivery.fleet-access.js'
import { recordReadingIfChanged } from './delivery.usage-history.js'
import * as repository from './delivery.repository.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import type { ExecutionUsageInput } from '@876/projects/ai-execution-runtime'
import type {
  LimitSnapshotInput,
  RecordLimitSnapshotsInput,
  RecordLimitSnapshotsResult,
  RecordUsageResult,
  UsageAccountLimits,
  UsageObservationInput,
} from '@876/projects'
import { usageObservationInputSchema } from '@876/projects'
import type { UsageSummaryGroup, UsageSummaryQuery } from '@876/projects'

const ROLLUP_QUALITIES = ['reported', 'estimated']
const MILLION = new Prisma.Decimal(1_000_000)
const ZERO = new Prisma.Decimal(0)

type Observation = Awaited<
  ReturnType<typeof prisma.usageObservation.findMany>
>[number]
type PricingRow = Awaited<
  ReturnType<typeof prisma.aiModelRoutePricing.findMany>
>[number]

type Tokens = {
  inputTokens: number
  cachedInputTokens: number
  cacheWriteTokens: number
  outputTokens: number
  reasoningTokens: number
}

function emptyTokens(): Tokens {
  return {
    inputTokens: 0,
    cachedInputTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
  }
}

function addTokens(into: Tokens, row: Tokens) {
  into.inputTokens += row.inputTokens
  into.cachedInputTokens += row.cachedInputTokens
  into.cacheWriteTokens += row.cacheWriteTokens
  into.outputTokens += row.outputTokens
  into.reasoningTokens += row.reasoningTokens
}

function priceAt(rows: PricingRow[], observedAt: bigint): PricingRow | null {
  const matching = rows
    .filter(
      (row) =>
        row.effectiveFrom <= observedAt &&
        (row.effectiveTo === null || observedAt < row.effectiveTo)
    )
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))
  return matching[0] ?? null
}

type UsageDb = Prisma.TransactionClient | typeof prisma

/** Price rows for one model on the Execution's route, or its provider's native route. */
async function pricingRowsFor(
  modelKey: string,
  routeKey: string | null,
  db: UsageDb = prisma
): Promise<PricingRow[]> {
  if (routeKey) {
    return db.aiModelRoutePricing.findMany({
      where: { modelKey, routeKey },
    })
  }
  const model = await db.aiModel.findFirst({
    where: { key: modelKey },
    select: { providerKey: true },
  })
  const rows = await db.aiModelRoutePricing.findMany({
    where: model
      ? { modelKey, route: { gatewayProviderKey: model.providerKey } }
      : { modelKey },
  })
  return new Set(rows.map((row) => row.routeKey)).size === 1 ? rows : []
}

export function observationCost(
  row: Pick<
    Observation,
    'inputTokens' | 'cachedInputTokens' | 'cacheWriteTokens' | 'outputTokens'
  >,
  price: Pick<
    PricingRow,
    | 'inputPerMillion'
    | 'outputPerMillion'
    | 'cachedInputPerMillion'
    | 'cacheWritePerMillion'
  >
): Prisma.Decimal {
  const inputRate = price.inputPerMillion as Prisma.Decimal
  const outputRate = price.outputPerMillion as Prisma.Decimal
  const cachedRate = (price.cachedInputPerMillion ??
    inputRate) as Prisma.Decimal
  const writeRate = (price.cacheWritePerMillion ?? inputRate) as Prisma.Decimal
  // `inputTokens` includes cache reads and cache writes; each is billed once, at its own rate.
  const plainInput = Math.max(
    0,
    row.inputTokens - row.cachedInputTokens - row.cacheWriteTokens
  )
  return new Prisma.Decimal(plainInput)
    .mul(inputRate)
    .add(new Prisma.Decimal(row.cachedInputTokens).mul(cachedRate))
    .add(new Prisma.Decimal(row.cacheWriteTokens).mul(writeRate))
    .add(new Prisma.Decimal(row.outputTokens).mul(outputRate))
    .div(MILLION)
}

/**
 * A client-supplied report describes the same session as a history scan or live
 * events; when an Execution has any other source, its client report is left out
 * so the tokens are not counted twice.
 */
function selectObservations(rows: Observation[]): Observation[] {
  const withDirectSource = new Set(
    rows
      .filter((row) => row.source !== 'client-report')
      .map((r) => r.executionId)
  )
  return rows.filter(
    (row) =>
      row.source !== 'client-report' || !withDirectSource.has(row.executionId)
  )
}

type PricingByRoute = Map<string, PricingRow[]>

function pricingKey(modelKey: string, routeKey: string | null): string {
  return `${modelKey}\0${routeKey ?? ''}`
}

async function loadPricing(
  pairs: Array<{ modelKey: string; routeKey: string | null }>,
  db: UsageDb = prisma
): Promise<PricingByRoute> {
  const pricing: PricingByRoute = new Map()
  for (const { modelKey, routeKey } of pairs) {
    const key = pricingKey(modelKey, routeKey)
    if (!pricing.has(key)) {
      pricing.set(key, await pricingRowsFor(modelKey, routeKey, db))
    }
  }
  return pricing
}

/** The price row for an observation, or null when it cannot be priced. */
function priceFor(
  row: Observation,
  routeKey: string | null,
  pricing: PricingByRoute
): PricingRow | null {
  if (!row.modelKey) return null
  const price = priceAt(
    pricing.get(pricingKey(row.modelKey, routeKey)) ?? [],
    row.observedAt
  )
  return price?.inputPerMillion && price.outputPerMillion ? price : null
}

type Rollup = RecordUsageResult['rollup']

/** The only writer of ExecutionUsage: derives it from this Execution's observations. */
export async function recomputeExecutionUsage(
  tenantId: string,
  executionId: string,
  extra: { durationMs?: number; reportedCurrency?: string } = {},
  db: UsageDb = prisma
): Promise<Rollup> {
  const [execution, stored, existingUsage] = await Promise.all([
    db.execution.findFirst({
      where: { id: executionId, tenantId },
      select: { routeKey: true },
    }),
    db.usageObservation.findMany({
      where: { tenantId, executionId, quality: { in: ROLLUP_QUALITIES } },
    }),
    db.executionUsage.findFirst({
      where: { tenantId, executionId },
      select: { reportedCurrency: true },
    }),
  ])
  const observations = selectObservations(stored)
  const routeKey = execution?.routeKey ?? null
  const totals = emptyTokens()
  const byModel: Record<string, Tokens> = {}
  const fingerprints = new Set<string>()
  let reportedCost: Prisma.Decimal | null = null
  for (const row of observations) {
    addTokens(totals, row)
    const label = row.modelKey ?? row.rawModel ?? 'unknown'
    addTokens((byModel[label] ??= emptyTokens()), row)
    if (row.sourceFingerprint) fingerprints.add(row.sourceFingerprint)
    if (row.reportedCost !== null)
      reportedCost = (reportedCost ?? ZERO).add(row.reportedCost)
  }

  const pricing = await loadPricing(
    observations.flatMap((row) =>
      row.modelKey ? [{ modelKey: row.modelKey, routeKey }] : []
    ),
    db
  )
  let calculated: Prisma.Decimal | null = null
  let unpriced = 0
  const used = new Map<string, PricingRow>()
  for (const row of observations) {
    const price = priceFor(row, routeKey, pricing)
    if (!price) {
      unpriced += 1
      continue
    }
    used.set(price.id, price)
    calculated = (calculated ?? ZERO).add(observationCost(row, price))
  }
  const currencies = new Set([...used.values()].map((row) => row.currency))
  // A total that leaves out unpriced observations would read as complete: report none instead.
  const complete = currencies.size === 1 && unpriced === 0
  const calculatedCost = complete ? calculated : null
  const calculatedCurrency = complete ? [...currencies][0]! : null
  const pricingId = complete && used.size === 1 ? [...used.keys()][0]! : null

  const reportedCurrency =
    reportedCost === null
      ? (extra.reportedCurrency ?? null)
      : (extra.reportedCurrency ?? existingUsage?.reportedCurrency ?? 'USD')

  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const usagePayload = {
    id: generateId('executionUsage'),
    tenantId,
    executionId,
    inputTokens: totals.inputTokens,
    cachedInputTokens: totals.cachedInputTokens,
    outputTokens: totals.outputTokens,
    reasoningTokens: totals.reasoningTokens,
    cacheWrites: totals.cacheWriteTokens,
    cacheReads: totals.cachedInputTokens,
    requestCount: observations.length,
    reportedCost,
    reportedCurrency,
    durationMs: extra.durationMs,
    calculatedCost,
    calculatedCurrency,
    pricingId,
    metadata: { byModel, sources: [...fingerprints] },
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  await repository.upsertExecutionUsage(usagePayload, db)
  return {
    executionId,
    ...totals,
    requestCount: observations.length,
    reportedCost: reportedCost === null ? null : reportedCost.toString(),
    calculatedCost: calculatedCost === null ? null : calculatedCost.toString(),
    calculatedCurrency,
    pricingId,
    unpricedObservations: unpriced,
  }
}

type ObservationInput = ReturnType<typeof usageObservationInputSchema.parse>

type ObservationExecution = {
  id: string
  runId: string
  harnessKey: string | null
  modelKey: string | null
  rawModelIdentifier: string | null
}

async function buildObservationRows(
  tenantId: string,
  execution: ObservationExecution,
  observations: ObservationInput[]
) {
  const run = await repository.retrieveRun(tenantId, execution.runId)
  const created = toDbUnixSeconds(nowUnixSeconds())
  // An observation without its own model is priced as the Execution's model.
  const executionModel = execution.rawModelIdentifier ?? execution.modelKey
  const rawModelOf = (o: ObservationInput) => o.rawModel ?? executionModel
  const models = new Map<string, string | null>()
  for (const raw of new Set(
    observations.flatMap((o) => {
      const rawModel = rawModelOf(o)
      return rawModel ? [rawModel] : []
    })
  )) {
    const catalog = await resolveCatalogModel({
      tenantId,
      rawModelIdentifier: raw,
      harnessKey: execution.harnessKey,
      recordObservation: false,
    })
    models.set(raw, catalog.canonicalModelKey)
  }
  const projectId = run?.projectId ?? null
  const rows = observations.map((o) => {
    const rawModel = rawModelOf(o)
    return {
      id: generateId('usageObservation'),
      tenantId,
      executionId: execution.id,
      runId: execution.runId,
      projectId,
      harnessKey: o.harnessKey ?? execution.harnessKey,
      modelKey: rawModel ? (models.get(rawModel) ?? null) : null,
      rawModel: rawModel ?? null,
      source: o.source,
      sourceEventId: o.sourceEventId,
      sourceFingerprint: o.sourceFingerprint ?? null,
      inputTokens: o.inputTokens,
      cachedInputTokens: o.cachedInputTokens,
      cacheWriteTokens: o.cacheWriteTokens,
      outputTokens: o.outputTokens,
      reasoningTokens: o.reasoningTokens,
      reportedCost:
        o.reportedCost === undefined
          ? null
          : new Prisma.Decimal(o.reportedCost),
      quality: o.quality,
      observedAt: toDbUnixSeconds(o.observedAt),
      createdAt: created,
    }
  })
  return { rows, projectId }
}

export async function recordUsage(
  organizationId: string,
  executionId: string,
  body: { observations: UsageObservationInput[] }
): Promise<ServiceResult<RecordUsageResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const tenantId = tenant.data.id
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution)
    return { data: null, error: getError('projects/execution-not-found') }
  const observations = body.observations.map((o) =>
    usageObservationInputSchema.parse(o)
  )
  const { rows, projectId } = await buildObservationRows(
    tenantId,
    execution,
    observations
  )
  const { count: inserted } = await prisma.usageObservation.createMany({
    skipDuplicates: true,
    data: rows,
  })
  const rollup = await recomputeExecutionUsage(tenantId, executionId)
  if (inserted > 0) await checkBudgets(organizationId, tenantId, projectId)
  return {
    data: { inserted, duplicates: observations.length - inserted, rollup },
    error: null,
  }
}

/** A client-supplied usage report is one replaceable observation per Execution. */
export async function recordClientUsage(
  tenantId: string,
  executionId: string,
  usage: ExecutionUsageInput
): Promise<void> {
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution) return
  const cachedReadsInput = usage.cachedInputTokens ?? usage.cacheReads
  const parsed = usageObservationInputSchema.safeParse({
    source: 'client-report',
    sourceEventId: `client:${executionId}`,
    inputTokens: usage.inputTokens ?? 0,
    cachedInputTokens: cachedReadsInput ?? 0,
    cacheWriteTokens: usage.cacheWrites ?? 0,
    outputTokens: usage.outputTokens ?? 0,
    reasoningTokens: usage.reasoningTokens ?? 0,
    reportedCost: usage.reportedCost,
    quality: 'reported',
    observedAt: nowUnixSeconds(),
  })
  // A malformed client report must not fail the Execution update that carried it.
  if (!parsed.success) return
  const { rows } = await buildObservationRows(tenantId, execution, [
    parsed.data,
  ])
  const baseRow = rows[0]
  if (!baseRow) return
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id FROM projects_executions
      WHERE tenant_id = ${tenantId} AND id = ${executionId} FOR UPDATE`
    const existing = await tx.usageObservation.findFirst({
      where: { tenantId, executionId, source: 'client-report' },
    })
    const mergedRow = {
      ...baseRow,
      inputTokens: usage.inputTokens ?? existing?.inputTokens ?? 0,
      cachedInputTokens: cachedReadsInput ?? existing?.cachedInputTokens ?? 0,
      cacheWriteTokens: usage.cacheWrites ?? existing?.cacheWriteTokens ?? 0,
      outputTokens: usage.outputTokens ?? existing?.outputTokens ?? 0,
      reasoningTokens:
        usage.reasoningTokens ?? existing?.reasoningTokens ?? 0,
      reportedCost:
        usage.reportedCost !== undefined
          ? baseRow.reportedCost
          : (existing?.reportedCost ?? null),
    }
    await tx.usageObservation.deleteMany({
      where: { tenantId, executionId, source: 'client-report' },
    })
    await tx.usageObservation.createMany({ data: [mergedRow] })
    await recomputeExecutionUsage(
      tenantId,
      executionId,
      {
        durationMs: usage.durationMs,
        reportedCurrency: usage.reportedCurrency,
      },
      tx
    )
  })
}

export async function recordLimitSnapshots(
  organizationId: string,
  body: RecordLimitSnapshotsInput
): Promise<ServiceResult<RecordLimitSnapshotsResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const tenantId = tenant.data.id
  for (const snapshot of body.snapshots as LimitSnapshotInput[]) {
    const values = {
      observedOnMachineId: snapshot.observedOnMachineId,
      windowMinutes: snapshot.windowMinutes,
      scope: snapshot.scope ?? 'account',
      rawId: snapshot.rawId ?? null,
      unit: snapshot.unit ?? null,
      used: snapshot.cleared ? null : snapshot.used ?? null,
      limit: snapshot.cleared ? null : snapshot.limit ?? null,
      state: snapshot.state,
      cleared: snapshot.cleared ?? false,
      provenance: snapshot.provenance,
      usedPercent: snapshot.cleared ? null : snapshot.usedPercent,
      confidence: snapshot.confidence ?? 'medium',
      resetsAt:
        snapshot.cleared || snapshot.resetsAt === null ? null : toDbUnixSeconds(snapshot.resetsAt),
      observedAt: toDbUnixSeconds(snapshot.observedAt),
      receivedAt: toDbUnixSeconds(nowUnixSeconds()),
      unreadableReason: snapshot.unreadableReason ?? null,
      unreadableAt: snapshot.unreadableReason
        ? toDbUnixSeconds(snapshot.unreadableAt ?? snapshot.observedAt)
        : null,
    }
    // No machine in the key: a reading taken on one machine answers the others.
    // A missing scopeModel is null, never "any": undefined would match every row.
    const key = {
      tenantId,
      harnessKey: snapshot.harnessKey,
      accountRef: snapshot.accountRef,
      bucket: snapshot.bucket,
      windowKind: snapshot.windowKind,
      scopeModel: snapshot.scopeModel ?? null,
    }
    const existing = await prisma.agentLimitSnapshot.findFirst({
      where: key,
      select: {
        id: true,
        observedAt: true,
        cleared: true,
        state: true,
        usedPercent: true,
        used: true,
        limit: true,
        resetsAt: true,
        observedOnMachineId: true,
        unreadableAt: true,
      },
    })
    // An older reading (another session on the same account) never replaces a newer one.
    if (existing && (existing.observedAt > values.observedAt ||
      (existing.observedAt === values.observedAt && existing.cleared && !values.cleared))) continue
    // A failed read after the stored reading marks it; its times do not move.
    if (
      existing &&
      existing.observedAt === values.observedAt &&
      values.unreadableAt !== null &&
      (existing.unreadableAt === null || existing.unreadableAt < values.unreadableAt)
    ) {
      await prisma.agentLimitSnapshot.updateMany({
        where: { id: existing.id, tenantId, observedAt: values.observedAt },
        data: {
          unreadableReason: values.unreadableReason,
          unreadableAt: values.unreadableAt,
        },
      })
      continue
    }
    const observed = values.cleared ? { observedAt: { lte: values.observedAt } } : {
      OR: [
        { observedAt: { lt: values.observedAt } },
        { observedAt: values.observedAt, cleared: false },
      ],
    }
    // The same reading delivered again, or the same value read again: only the time moves.
    const unchanged =
      existing &&
      existing.cleared === values.cleared &&
      existing.state === values.state &&
      existing.usedPercent === values.usedPercent &&
      existing.used === values.used &&
      existing.limit === values.limit &&
      existing.resetsAt === values.resetsAt
    if (existing && unchanged) {
      if (existing.observedAt < values.observedAt)
        await prisma.agentLimitSnapshot.updateMany({
          where: { id: existing.id, tenantId, ...observed },
          data: {
            observedAt: values.observedAt,
            observedOnMachineId: values.observedOnMachineId,
            receivedAt: values.receivedAt,
            unreadableReason: values.unreadableReason,
            unreadableAt: values.unreadableAt,
          },
        })
    } else if (existing) {
      await prisma.agentLimitSnapshot.updateMany({
        where: {
          id: existing.id,
          tenantId,
          ...observed,
        },
        data: values,
      })
    } else {
      try {
        await prisma.agentLimitSnapshot.create({
          data: { id: generateId('limitSnapshot'), ...key, ...values },
        })
      } catch (error) {
        // A concurrent post created the row first: keep the newer reading.
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2002'
        )
          throw error
        await prisma.agentLimitSnapshot.updateMany({
          where: { ...key, ...observed },
          data: values,
        })
      }
    }
    if (!unchanged)
      await recordReadingIfChanged(key, {
        state: values.state,
        cleared: values.cleared,
        usedPercent: values.usedPercent,
        resetsAt: values.resetsAt,
        observedAt: values.observedAt,
        observedOnMachineId: values.observedOnMachineId,
      })
    if (snapshot.state === 'available' && !snapshot.cleared) {
      await repository.clearBucketRouteSuspensions({
        tenantId,
        harnessKey: snapshot.harnessKey,
        accountRef: snapshot.accountRef,
        bucket: snapshot.bucket,
        now: toDbUnixSeconds(nowUnixSeconds()),
        reasonOnly: 'quota',
        observedAtUpTo: values.observedAt,
      })
    }
  }
  return { data: { recorded: body.snapshots.length }, error: null }
}

export type UsageSummary = {
  since: string
  until: string
  groupBy: 'day' | 'model' | 'harness' | 'project' | 'user' | 'run'
  costLabel: 'estimate'
  groups: UsageSummaryGroup[]
  limits: UsageAccountLimits[]
}

type UsageGroup = {
  tokens: Tokens
  /** Cost of the priced observations only. */
  cost: Prisma.Decimal
  currencies: Set<string>
  unpriced: number
}

type GroupBy = UsageSummary['groupBy']

function dayStartSeconds(day: string): bigint {
  return BigInt(Math.floor(Date.parse(`${day}T00:00:00.000Z`) / 1000))
}

/** Groups the month's or range's observations with their priced cost, exact in Decimal. */
async function aggregateUsage(
  tenantId: string,
  query: {
    since: string
    until: string
    groupBy: GroupBy
    projectId?: string
    projectIds?: string[]
    runId?: string
  }
): Promise<Map<string, UsageGroup>> {
  const projectFilter =
    query.projectId && query.projectIds !== undefined
      ? query.projectIds.includes(query.projectId)
        ? { projectId: query.projectId }
        : { projectId: { in: [] as string[] } }
      : query.projectId
        ? { projectId: query.projectId }
        : query.projectIds !== undefined
          ? { projectId: { in: query.projectIds } }
          : {}
  const stored = await prisma.usageObservation.findMany({
    where: {
      tenantId,
      quality: { in: ROLLUP_QUALITIES },
      observedAt: {
        gte: dayStartSeconds(query.since),
        lt: dayStartSeconds(query.until) + 86400n,
      },
      ...projectFilter,
      ...(query.runId ? { runId: query.runId } : {}),
    },
  })
  const observations = selectObservations(stored)

  const executions = await prisma.execution.findMany({
    where: {
      tenantId,
      id: { in: [...new Set(observations.map((row) => row.executionId))] },
    },
    select: {
      id: true,
      routeKey: true,
      harnessSession: { select: { userId: true } },
    },
  })
  const executionById = new Map(executions.map((exec) => [exec.id, exec]))
  const routeKeyOf = (row: Observation) =>
    executionById.get(row.executionId)?.routeKey ?? null

  const pricing = await loadPricing(
    observations.flatMap((row) =>
      row.modelKey
        ? [{ modelKey: row.modelKey, routeKey: routeKeyOf(row) }]
        : []
    )
  )

  function groupKeyOf(row: Observation): string {
    switch (query.groupBy) {
      case 'day':
        return new Date(Number(row.observedAt) * 1000)
          .toISOString()
          .slice(0, 10)
      case 'model':
        return row.modelKey ?? row.rawModel ?? 'unknown'
      case 'harness':
        return row.harnessKey ?? 'unknown'
      case 'project':
        return row.projectId ?? 'unknown'
      case 'user':
        return (
          executionById.get(row.executionId)?.harnessSession?.userId ??
          'unknown'
        )
      case 'run':
        return row.runId ?? 'unknown'
    }
  }

  const groups = new Map<string, UsageGroup>()
  for (const row of observations) {
    const key = groupKeyOf(row)
    let group = groups.get(key)
    if (!group) {
      group = {
        tokens: emptyTokens(),
        cost: ZERO,
        currencies: new Set(),
        unpriced: 0,
      }
      groups.set(key, group)
    }
    addTokens(group.tokens, row)
    const price = priceFor(row, routeKeyOf(row), pricing)
    if (!price) {
      group.unpriced += 1
      continue
    }
    group.currencies.add(price.currency)
    group.cost = group.cost.add(observationCost(row, price))
  }
  return groups
}

export async function usageSummary(
  organizationId: string,
  query: UsageSummaryQuery,
  readableProjectIds?: string[],
  viewer?: FleetViewer
): Promise<ServiceResult<UsageSummary>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const tenantId = tenant.data.id

  if (readableProjectIds !== undefined) {
    if (query.projectId && !readableProjectIds.includes(query.projectId)) {
      return { data: null, error: getError('projects/project-not-found') }
    }
    if (query.runId) {
      const run = await prisma.run.findFirst({
        where: { tenantId, id: query.runId },
        select: { projectId: true },
      })
      if (!run || !readableProjectIds.includes(run.projectId)) {
        return { data: null, error: getError('projects/run-not-found') }
      }
    }
  }

  const now = nowUnixSeconds()
  const since = query.since
  const until =
    query.until ?? new Date(now * 1000).toISOString().slice(0, 10)
  const groupBy = query.groupBy ?? 'model'

  const [aggregated, snapshots, accounts] = await Promise.all([
    aggregateUsage(tenantId, {
      since,
      until,
      groupBy,
      projectId: query.projectId,
      projectIds: readableProjectIds,
      runId: query.runId,
    }),
    prisma.agentLimitSnapshot.findMany({
      where: { tenantId },
      orderBy: { observedAt: 'desc' },
    }),
    listAccounts(tenantId),
  ])

  // Another user's private account and its usage are not part of this viewer's summary.
  const visibleAccounts = accounts.filter((account) =>
    canSee(viewer, account, 'fleet')
  )
  const hiddenRefs = hiddenAccountRefs(viewer, accounts)
  const visibleSnapshots =
    hiddenRefs.size > 0
      ? snapshots.filter((row) => !hiddenRefs.has(row.accountRef))
      : snapshots

  const groups = [...aggregated.entries()].map(([key, g]) => {
    // A cost that leaves out unpriced observations would read as complete: report none.
    const complete = g.unpriced === 0 && g.currencies.size === 1
    return {
      key,
      ...g.tokens,
      estimatedCost: complete ? g.cost.toNumber() : null,
      currency: complete ? [...g.currencies][0]! : null,
      unpricedObservations: g.unpriced,
    }
  })

  return {
    data: {
      since,
      until,
      groupBy,
      costLabel: 'estimate',
      groups,
      limits: buildUsageAccountLimits({
        accounts: visibleAccounts,
        snapshots: visibleSnapshots,
        now,
      }),
    },
    error: null,
  }
}

type UsageBudgetValue = {
  period: 'month'
  amount: number
  currency: string
  warnAtPercent: number[]
  mode: 'warn' | 'block-delegation'
}

export type BudgetStatus = {
  budget: UsageBudgetValue
  spent: Prisma.Decimal
  scope: string
  scopeKey: string
  isOrgScope: boolean
  month: string
}

/**
 * Preferences are stored under the organization id; usage rows under the tenant
 * id. Unpriced observations are not guessed: the priced subset is a lower bound,
 * so a warning is never raised that the real spend would not also justify.
 * A budget in another currency than the prices is skipped (null).
 */
export async function budgetStatus(
  organizationId: string,
  tenantId: string,
  projectId?: string | null
): Promise<BudgetStatus | null> {
  const resolvedList = await resolveForProject(
    organizationId,
    projectId ?? '',
    ['usage.budget']
  )
  const resolved = resolvedList.find((r) => r.key === 'usage.budget')
  const budget = (resolved?.value ?? null) as UsageBudgetValue | null
  if (!budget || typeof budget.amount !== 'number' || budget.amount <= 0) {
    return null
  }

  const isOrgScope = resolved?.source === 'organization' || !projectId
  const nowIso = new Date(nowUnixSeconds() * 1000).toISOString()
  const month = nowIso.slice(0, 7)

  const groups = await aggregateUsage(tenantId, {
    since: `${month}-01`,
    until: nowIso.slice(0, 10),
    groupBy: 'project',
    ...(isOrgScope ? {} : { projectId: projectId! }),
  })
  let spent = ZERO
  for (const group of groups.values()) {
    if (
      [...group.currencies].some((currency) => currency !== budget.currency)
    ) {
      return null
    }
    spent = spent.add(group.cost)
  }

  let scope = 'organization'
  let scopeKey = 'org'
  if (!isOrgScope && projectId) {
    scopeKey = projectId
    const project = await prisma.project.findFirst({
      where: { id: projectId, tenantId },
      select: { name: true },
    })
    scope = project?.name ?? projectId
  }
  return { budget, spent, scope, scopeKey, isOrgScope, month }
}

export async function checkBudgets(
  organizationId: string,
  tenantId: string,
  projectId?: string | null
): Promise<repository.ExecutionNoticeRow[]> {
  try {
    const status = await budgetStatus(organizationId, tenantId, projectId)
    if (!status) return []
    const { budget, spent: cost, scope, scopeKey, isOrgScope, month } = status

    const created: repository.ExecutionNoticeRow[] = []
    const amount = new Prisma.Decimal(budget.amount)
    const thresholds = [...(budget.warnAtPercent ?? [])].sort((a, b) => a - b)
    for (const percent of thresholds) {
      if (cost.mul(100).lt(amount.mul(percent))) continue
      created.push(
        ...(await produceBudgetWarningNotice({
          tenantId,
          scopeKey,
          scope,
          month,
          percent,
          period: budget.period,
          amount: budget.amount,
          currency: budget.currency,
          ...(isOrgScope ? {} : { projectId: projectId! }),
        }))
      )
    }
    return created
  } catch {
    return []
  }
}
