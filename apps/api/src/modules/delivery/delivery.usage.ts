import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { parseStoredPricingRules } from '../ai-catalog/sources/pricing.js'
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
import type {
  CostBasis,
  ExecutionUsageRollup,
  LimitSnapshotInput,
  RecordLimitSnapshotsInput,
  RecordLimitSnapshotsResult,
  TokenCounts,
  UsageAccountLimits,
  UsageSummaryGroup,
  UsageSummaryGroupBy,
  UsageSummaryQuery,
} from '@876/projects'
import {
  addCounts,
  addTokenCounts,
  emptyTokenCounts,
  totalTokens,
} from '@876/projects'
import { USAGE_FRESH_SECONDS } from '@876/projects/usage-ledger'
import {
  completenessOf,
  groupCompleteness,
  type UsageState,
} from './delivery.usage-completeness.js'

const MILLION = new Prisma.Decimal(1_000_000)
const ZERO = new Prisma.Decimal(0)

type Observation = Awaited<
  ReturnType<typeof prisma.usageObservation.findMany>
>[number]
type PricingRow = Awaited<
  ReturnType<typeof prisma.aiModelRoutePricing.findMany>
>[number]

export type PricingRoute = {
  key: string
  kind: string | null
  gatewayProviderKey: string | null
}

export type ObservationCostPrice = Pick<
  PricingRow,
  | 'inputPerMillion'
  | 'outputPerMillion'
  | 'cachedInputPerMillion'
  | 'cacheWritePerMillion'
> & {
  pricingRules?: unknown
  serviceTier?: string | null
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Reads an execution's recorded fast service tier from `Execution.runtimeConfiguration.options`.
 * Returns `'fast'` only when explicitly recorded; priority/flex/batch remain standard (D13).
 */
export function executionServiceTier(
  runtimeConfiguration: unknown
): 'fast' | null {
  if (!isPlainRecord(runtimeConfiguration)) return null
  const options = runtimeConfiguration['options']
  if (!Array.isArray(options)) return null
  for (const entry of options) {
    if (!isPlainRecord(entry)) continue
    const semanticKey = entry['semanticKey']
    const rawKey = entry['rawKey']
    const value = entry['effectiveValue'] ?? entry['requestedValue']
    if (
      (semanticKey === 'service-tier' ||
        semanticKey === 'speed-mode' ||
        rawKey === 'service_tier' ||
        rawKey === 'serviceTier') &&
      value === 'fast'
    ) {
      return 'fast'
    }
    if (rawKey === 'fast' && (value === true || value === 'fast')) {
      return 'fast'
    }
  }
  return null
}

function priceAt(
  rows: PricingRow[],
  observedAt: bigint,
  serviceTier: string | null = null
): PricingRow | null {
  const inWindow = rows.filter(
    (row) =>
      row.effectiveFrom <= observedAt &&
      (row.effectiveTo === null || observedAt < row.effectiveTo)
  )
  const sortNewest = (list: PricingRow[]) =>
    list.sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))

  if (serviceTier === 'fast') {
    const fastRows = sortNewest(
      inWindow.filter((row) => row.serviceTier === 'fast')
    )
    if (fastRows[0]) return fastRows[0]
  }
  const standardRows = sortNewest(
    inWindow.filter((row) => (row.serviceTier ?? null) === null)
  )
  return standardRows[0] ?? null
}

type UsageDb = Prisma.TransactionClient | typeof prisma

function isGatewayRoute(
  route: PricingRoute | null,
  developerProviderKey: string | null
): route is PricingRoute & { gatewayProviderKey: string } {
  if (!route) return false
  if (route.kind === 'native' || route.kind === 'subscription') return false
  if (!route.gatewayProviderKey) return false
  return route.gatewayProviderKey !== developerProviderKey
}

function isMeteredRoute(route: PricingRoute | null): boolean {
  if (!route) return false
  if (route.kind === 'gateway') return true
  if (route.kind === 'native' && route.gatewayProviderKey !== null) return true
  return false
}

/**
 * Price rows for one model on the Execution's route:
 * - A gateway route uses only that gateway route's rows (never falls back).
 * - A native, subscription or missing route uses `direct:<developer provider>`,
 *   where the developer provider is `AiModel.providerKey` (D11).
 */
export async function pricingRowsFor(
  modelKey: string,
  route: PricingRoute | null,
  db: UsageDb = prisma
): Promise<PricingRow[]> {
  const model = await db.aiModel.findFirst({
    where: { key: modelKey },
    select: { providerKey: true },
  })
  if (isGatewayRoute(route, model?.providerKey ?? null)) {
    return db.aiModelRoutePricing.findMany({
      where: { modelKey, routeKey: route.key },
    })
  }
  if (!model?.providerKey) return []
  return db.aiModelRoutePricing.findMany({
    where: { modelKey, routeKey: `direct:${model.providerKey}` },
  })
}

function resolveEffectiveRates(
  row: Pick<TokenCounts, 'inputTokens'>,
  price: ObservationCostPrice
): {
  inputRate: Prisma.Decimal
  outputRate: Prisma.Decimal
  cachedRate: Prisma.Decimal
  writeRate: Prisma.Decimal
} {
  const rules = parseStoredPricingRules(price.pricingRules)
  let matchedRule: (typeof rules)[number] | null = null
  for (const rule of rules) {
    if (rule.above < (row.inputTokens ?? 0)) {
      if (!matchedRule || rule.above > matchedRule.above) {
        matchedRule = rule
      }
    }
  }

  const baseInput = price.inputPerMillion as Prisma.Decimal
  const baseOutput = price.outputPerMillion as Prisma.Decimal
  const inputRate =
    matchedRule?.input != null
      ? new Prisma.Decimal(matchedRule.input)
      : baseInput
  const outputRate =
    matchedRule?.output != null
      ? new Prisma.Decimal(matchedRule.output)
      : baseOutput
  const cachedRate =
    matchedRule?.cacheRead != null
      ? new Prisma.Decimal(matchedRule.cacheRead)
      : ((price.cachedInputPerMillion ?? inputRate) as Prisma.Decimal)
  const writeRate =
    matchedRule?.cacheWrite != null
      ? new Prisma.Decimal(matchedRule.cacheWrite)
      : ((price.cacheWritePerMillion ?? inputRate) as Prisma.Decimal)

  return { inputRate, outputRate, cachedRate, writeRate }
}

type PricedCounts = Omit<TokenCounts, 'reasoningTokens'>

/** Both kinds of write have one price today. */
function cacheWrites(
  row: Pick<TokenCounts, 'cacheWrite5mTokens' | 'cacheWrite1hTokens'>
): number {
  return (row.cacheWrite5mTokens ?? 0) + (row.cacheWrite1hTokens ?? 0)
}

export function observationCost(
  row: PricedCounts,
  price: ObservationCostPrice,
  _serviceTier?: string | null
): Prisma.Decimal {
  const { inputRate, outputRate, cachedRate, writeRate } =
    resolveEffectiveRates(row, price)
  // `inputTokens` includes cache reads and cache writes; each is billed once, at its own rate.
  const cached = row.cachedInputTokens ?? 0
  const written = cacheWrites(row)
  const plainInput = Math.max(0, (row.inputTokens ?? 0) - cached - written)
  return new Prisma.Decimal(plainInput)
    .mul(inputRate)
    .add(new Prisma.Decimal(cached).mul(cachedRate))
    .add(new Prisma.Decimal(written).mul(writeRate))
    .add(new Prisma.Decimal(row.outputTokens ?? 0).mul(outputRate))
    .div(MILLION)
}

/** What cache reads saved, less what cache writes cost above plain input. Can be negative. */
export function observationCacheSavings(
  row: Omit<PricedCounts, 'outputTokens'>,
  price: ObservationCostPrice
): Prisma.Decimal {
  const { inputRate, cachedRate, writeRate } = resolveEffectiveRates(row, price)
  return new Prisma.Decimal(row.cachedInputTokens ?? 0)
    .mul(inputRate.sub(cachedRate))
    .sub(new Prisma.Decimal(cacheWrites(row)).mul(writeRate.sub(inputRate)))
    .div(MILLION)
}

function cacheHitRateOf(
  inputTokens: number | null,
  cachedInputTokens: number | null
): number | null {
  if (!inputTokens || cachedInputTokens === null) return null
  return new Prisma.Decimal(cachedInputTokens).div(inputTokens).toNumber()
}

/**
 * A self-report describes the same session as the tool's own records; when an
 * Execution has any other source, its self-report is left out so the tokens are
 * not counted twice.
 */
function selectObservations(rows: Observation[]): Observation[] {
  const withDirectSource = new Set(
    rows.filter((row) => row.source !== 'self-report').map((r) => r.executionId)
  )
  return rows.filter(
    (row) =>
      row.source !== 'self-report' || !withDirectSource.has(row.executionId)
  )
}

type PricingByRoute = Map<string, PricingRow[]>

function pricingKey(modelKey: string, route: PricingRoute | null): string {
  return `${modelKey}\0${route ? `${route.key}:${route.kind ?? ''}:${route.gatewayProviderKey ?? ''}` : ''}`
}

async function loadPricing(
  pairs: Array<{ modelKey: string; route: PricingRoute | null }>,
  db: UsageDb = prisma
): Promise<PricingByRoute> {
  const pricing: PricingByRoute = new Map()
  for (const { modelKey, route } of pairs) {
    const key = pricingKey(modelKey, route)
    if (!pricing.has(key)) {
      pricing.set(key, await pricingRowsFor(modelKey, route, db))
    }
  }
  return pricing
}

/** The price row for an observation, or null when it cannot be priced. */
function priceFor(
  row: Observation,
  route: PricingRoute | null,
  serviceTier: string | null,
  pricing: PricingByRoute
): PricingRow | null {
  if (!row.modelKey || row.inputTokens === null || row.outputTokens === null)
    return null
  const price = priceAt(
    pricing.get(pricingKey(row.modelKey, route)) ?? [],
    row.observedAt,
    serviceTier
  )
  return price?.inputPerMillion != null && price.outputPerMillion != null
    ? price
    : null
}

type Rollup = ExecutionUsageRollup

/** What an upload says about the state of the read, beside its records. */
export type UsageReadUpdate = {
  durationMs?: number
  /** `finished` after the last read of an ended session, `open` when more can come. */
  read?: 'finished' | 'open'
  /** The session file could not be found, or was found again. */
  fileMissing?: boolean
  harnessTotalTokens?: number
}

/**
 * Everything stored for the native sessions of an execution. The tool's own
 * total of a resumed session holds what earlier executions spent in it.
 */
async function sessionTotalTokens(
  db: UsageDb,
  tenantId: string,
  executionId: string,
  observations: Observation[]
): Promise<bigint> {
  const own = totalTokens(
    observations.reduce((totals, row) => {
      addTokenCounts(totals, row)
      return totals
    }, emptyTokenCounts())
  )
  const sessions = new Set(
    observations.flatMap((row) => row.nativeSessionId ?? [])
  )
  if (sessions.size === 0) return BigInt(own ?? 0)
  const others = await db.usageObservation.aggregate({
    where: {
      tenantId,
      nativeSessionId: { in: [...sessions] },
      executionId: { not: executionId },
    },
    _sum: { inputTokens: true, outputTokens: true },
  })
  return (
    BigInt(own ?? 0) +
    BigInt(others._sum.inputTokens ?? 0) +
    BigInt(others._sum.outputTokens ?? 0)
  )
}

export async function computeExecutionUsage(
  tenantId: string,
  executionId: string,
  update: UsageReadUpdate = {},
  db: UsageDb = prisma
) {
  const [execution, stored, existingUsage] = await Promise.all([
    db.execution.findFirst({
      where: { id: executionId, tenantId },
      select: { routeKey: true, runtimeConfiguration: true },
    }),
    db.usageObservation.findMany({
      where: { tenantId, executionId },
    }),
    db.executionUsage.findFirst({
      where: { tenantId, executionId },
      select: {
        lastReadAt: true,
        harnessTotalTokens: true,
        incompleteReasons: true,
      },
    }),
  ])
  const route: PricingRoute | null = execution?.routeKey
    ? await db.aiRoute.findUnique({
        where: { key: execution.routeKey },
        select: { key: true, kind: true, gatewayProviderKey: true },
      })
    : null
  const serviceTier = executionServiceTier(execution?.runtimeConfiguration)
  const observations = selectObservations(stored)
  const totals = emptyTokenCounts()
  const byModel: Record<string, TokenCounts> = {}
  let reportedCost: Prisma.Decimal | null = null
  let reportedCurrency: string | null = null
  for (const row of observations) {
    addTokenCounts(totals, row)
    const label = row.modelKey ?? row.rawModel ?? 'unknown'
    addTokenCounts((byModel[label] ??= emptyTokenCounts()), row)
    if (row.billedCost !== null) {
      reportedCost = (reportedCost ?? ZERO).add(row.billedCost)
      reportedCurrency ??= row.billedCurrency
    }
  }

  const pricing = await loadPricing(
    observations.flatMap((row) =>
      row.modelKey ? [{ modelKey: row.modelKey, route }] : []
    ),
    db
  )
  let calculated: Prisma.Decimal | null = null
  let cacheSavings: Prisma.Decimal | null = null
  let unpriced = 0
  const used = new Map<string, PricingRow>()
  for (const row of observations) {
    const price = priceFor(row, route, serviceTier, pricing)
    if (!price) {
      unpriced += 1
      continue
    }
    used.set(price.id, price)
    calculated = (calculated ?? ZERO).add(
      observationCost(row, price, serviceTier)
    )
    cacheSavings = (cacheSavings ?? ZERO).add(
      observationCacheSavings(row, price)
    )
  }
  const currencies = new Set([...used.values()].map((row) => row.currency))
  // A single execution with any unpriced observation shows Unknown (D11).
  const complete = currencies.size === 1 && unpriced === 0
  const calculatedCost = complete ? calculated : null
  const calculatedCurrency = complete ? [...currencies][0]! : null
  const pricingId = complete && used.size === 1 ? [...used.keys()][0]! : null

  const lastReadAt =
    update.read === 'finished'
      ? toDbUnixSeconds(nowUnixSeconds())
      : update.read === 'open'
        ? null
        : (existingUsage?.lastReadAt ?? null)
  const harnessTotalTokens =
    update.harnessTotalTokens !== undefined
      ? BigInt(update.harnessTotalTokens)
      : (existingUsage?.harnessTotalTokens ?? null)
  const state = completenessOf({
    records: observations,
    finalRead: lastReadAt !== null,
    fileMissing:
      update.fileMissing ??
      existingUsage?.incompleteReasons.includes('file-missing') ??
      false,
    harnessTotalTokens,
    capturedTotalTokens:
      harnessTotalTokens === null
        ? 0n
        : await sessionTotalTokens(db, tenantId, executionId, observations),
  })

  const rollup: Rollup = {
    executionId,
    ...totals,
    requestCount: observations.length,
    ...state,
    reportedCost: reportedCost === null ? null : reportedCost.toString(),
    calculatedCost: calculatedCost === null ? null : calculatedCost.toString(),
    calculatedCurrency,
    pricingId,
    unpricedObservations: unpriced,
    cacheHitRate: cacheHitRateOf(totals.inputTokens, totals.cachedInputTokens),
    cacheSavings: cacheSavings === null ? null : cacheSavings.toNumber(),
  }

  return {
    totals,
    byModel,
    lastReadAt,
    harnessTotalTokens,
    state,
    requestCount: observations.length,
    reportedCost,
    reportedCurrency,
    calculatedCost,
    calculatedCurrency,
    pricingId,
    rollup,
  }
}

/** The only writer of ExecutionUsage: derives it from this Execution's observations. */
export async function recomputeExecutionUsage(
  tenantId: string,
  executionId: string,
  update: UsageReadUpdate = {},
  db: UsageDb = prisma
): Promise<Rollup> {
  const computed = await computeExecutionUsage(
    tenantId,
    executionId,
    update,
    db
  )
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const usagePayload = {
    id: generateId('executionUsage'),
    tenantId,
    executionId,
    inputTokens: computed.totals.inputTokens,
    cachedInputTokens: computed.totals.cachedInputTokens,
    outputTokens: computed.totals.outputTokens,
    reasoningTokens: computed.totals.reasoningTokens,
    cacheWrites: addCounts(
      computed.totals.cacheWrite5mTokens,
      computed.totals.cacheWrite1hTokens
    ),
    cacheReads: computed.totals.cachedInputTokens,
    requestCount: computed.requestCount,
    reportedCost: computed.reportedCost,
    reportedCurrency: computed.reportedCurrency,
    durationMs: update.durationMs,
    calculatedCost: computed.calculatedCost,
    calculatedCurrency: computed.calculatedCurrency,
    pricingId: computed.pricingId,
    lastReadAt: computed.lastReadAt,
    harnessTotalTokens: computed.harnessTotalTokens,
    ...computed.state,
    metadata: { byModel: computed.byModel },
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  await repository.upsertExecutionUsage(usagePayload, db)
  return computed.rollup
}

export async function getExecutionUsage(
  organizationId: string,
  executionId: string
): Promise<ServiceResult<ExecutionUsageRollup>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const tenantId = tenant.data.id
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution)
    return { data: null, error: getError('projects/execution-not-found') }
  const computed = await computeExecutionUsage(tenantId, executionId)
  return { data: computed.rollup, error: null }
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
      used: snapshot.cleared ? null : (snapshot.used ?? null),
      limit: snapshot.cleared ? null : (snapshot.limit ?? null),
      state: snapshot.state,
      cleared: snapshot.cleared ?? false,
      provenance: snapshot.provenance,
      usedPercent: snapshot.cleared ? null : snapshot.usedPercent,
      confidence: snapshot.confidence ?? 'medium',
      resetsAt:
        snapshot.cleared || snapshot.resetsAt === null
          ? null
          : toDbUnixSeconds(snapshot.resetsAt),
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
    if (
      existing &&
      (existing.observedAt > values.observedAt ||
        (existing.observedAt === values.observedAt &&
          existing.cleared &&
          !values.cleared))
    )
      continue
    // One machine's failed read says nothing about a reading another machine took
    // while that reading is fresh: it neither marks it nor replaces its percentage.
    if (
      existing &&
      values.unreadableAt !== null &&
      existing.observedOnMachineId !== values.observedOnMachineId &&
      values.unreadableAt - existing.observedAt < BigInt(USAGE_FRESH_SECONDS) &&
      (existing.observedAt === values.observedAt ||
        (existing.usedPercent !== null && values.usedPercent === null))
    )
      continue
    // A failed read after the stored reading marks it; its times do not move.
    if (
      existing &&
      existing.observedAt === values.observedAt &&
      values.unreadableAt !== null &&
      (existing.unreadableAt === null ||
        existing.unreadableAt < values.unreadableAt)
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
    const observed = values.cleared
      ? { observedAt: { lte: values.observedAt } }
      : {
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
  groupBy: UsageSummaryGroupBy
  groups: UsageSummaryGroup[]
  limits: UsageAccountLimits[]
}

type UsageGroup = {
  tokens: TokenCounts
  executionIds: Set<string>
  /** Cost of the priced observations only. */
  cost: Prisma.Decimal
  currencies: Set<string>
  reportedCount: number
  calculatedCount: number
  unpriced: number
  cacheSavings: Prisma.Decimal | null
}

type UsageGroupState = ReturnType<typeof groupCompleteness>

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
    /** Only what was recorded for these Runs themselves. */
    runIds?: string[]
    issueId?: string
    goalId?: string
  }
): Promise<Map<string, UsageGroup & UsageGroupState>> {
  const hasScopedFilter = Boolean(
    query.projectId || query.runId || query.issueId || query.goalId
  )

  let executionIdFilter: { executionId: { in: string[] } } | null = null
  if (hasScopedFilter) {
    const executionIds = await repository.findExecutionIdsWithDescendants(
      tenantId,
      {
        projectId: query.projectId,
        projectIds: query.projectIds,
        runId: query.runId,
        issueId: query.issueId,
        goalId: query.goalId,
      }
    )
    if (executionIds.length === 0) return new Map()
    executionIdFilter = { executionId: { in: executionIds } }
  }

  const stored = await prisma.usageObservation.findMany({
    where: {
      tenantId,
      observedAt: {
        gte: dayStartSeconds(query.since),
        lt: dayStartSeconds(query.until) + 86400n,
      },
      ...(query.runIds ? { runId: { in: query.runIds } } : {}),
      ...(executionIdFilter
        ? executionIdFilter
        : query.projectIds !== undefined
          ? { projectId: { in: query.projectIds } }
          : {}),
    },
  })
  const observations = selectObservations(stored)
  if (observations.length === 0) return new Map()

  const executions = await prisma.execution.findMany({
    where: {
      tenantId,
      id: { in: [...new Set(observations.map((row) => row.executionId))] },
    },
    select: {
      id: true,
      routeKey: true,
      reasoningCanonical: true,
      runtimeConfiguration: true,
      harnessSession: { select: { userId: true } },
      usage: { select: { completeness: true, incompleteReasons: true } },
    },
  })
  const executionById = new Map(executions.map((exec) => [exec.id, exec]))
  const distinctRouteKeys = [
    ...new Set(
      executions.flatMap((exec) => (exec.routeKey ? [exec.routeKey] : []))
    ),
  ]
  const routes =
    distinctRouteKeys.length > 0
      ? await prisma.aiRoute.findMany({
          where: { key: { in: distinctRouteKeys } },
          select: { key: true, kind: true, gatewayProviderKey: true },
        })
      : []
  const routeByKey = new Map(routes.map((route) => [route.key, route]))
  const routeOf = (row: Observation): PricingRoute | null => {
    const key = executionById.get(row.executionId)?.routeKey ?? null
    return key ? (routeByKey.get(key) ?? null) : null
  }
  const serviceTierOf = (row: Observation): 'fast' | null =>
    executionServiceTier(
      executionById.get(row.executionId)?.runtimeConfiguration
    )

  const pricing = await loadPricing(
    observations.flatMap((row) =>
      row.modelKey ? [{ modelKey: row.modelKey, route: routeOf(row) }] : []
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
      case 'execution':
        return row.executionId
      case 'reasoning':
        return (
          executionById.get(row.executionId)?.reasoningCanonical ?? 'unknown'
        )
    }
  }

  const groups = new Map<string, UsageGroup>()
  for (const row of observations) {
    const key = groupKeyOf(row)
    let group = groups.get(key)
    if (!group) {
      group = {
        tokens: emptyTokenCounts(),
        executionIds: new Set(),
        cost: ZERO,
        currencies: new Set(),
        reportedCount: 0,
        calculatedCount: 0,
        unpriced: 0,
        cacheSavings: null,
      }
      groups.set(key, group)
    }
    addTokenCounts(group.tokens, row)
    group.executionIds.add(row.executionId)
    const route = routeOf(row)
    const serviceTier = serviceTierOf(row)
    const catalogPrice = priceFor(row, route, serviceTier, pricing)
    if (catalogPrice) {
      group.cacheSavings = (group.cacheSavings ?? ZERO).add(
        observationCacheSavings(row, catalogPrice)
      )
    }
    if (row.billedCost !== null && isMeteredRoute(route)) {
      group.reportedCount += 1
      group.cost = group.cost.add(row.billedCost)
      group.currencies.add(row.billedCurrency ?? 'USD')
      continue
    }
    if (!catalogPrice) {
      group.unpriced += 1
      continue
    }
    group.calculatedCount += 1
    group.currencies.add(catalogPrice.currency)
    group.cost = group.cost.add(observationCost(row, catalogPrice, serviceTier))
  }
  return new Map(
    [...groups].map(([key, group]) => [
      key,
      {
        ...group,
        ...groupCompleteness(
          [...group.executionIds].map((id) =>
            storedState(executionById.get(id)?.usage)
          )
        ),
      },
    ])
  )
}

/** The stored state; an execution whose usage was never added up is partial. */
function storedState(
  usage:
    { completeness: string; incompleteReasons: string[] } | null | undefined
): UsageState {
  return (usage ?? {
    completeness: 'partial',
    incompleteReasons: [],
  }) as UsageState
}

/** The cost of a group, when it has a price in one currency. */
function pricedCost(group: UsageGroup) {
  const [currency, ...others] = group.currencies
  return currency &&
    others.length === 0 &&
    group.reportedCount + group.calculatedCount > 0
    ? { amount: group.cost.toNumber(), currency }
    : null
}

/** Tokens and cost of each Run, over its whole life. */
export async function usageByRun(tenantId: string, runIds: string[]) {
  const groups = await aggregateUsage(tenantId, {
    since: '2000-01-01',
    until: new Date(nowUnixSeconds() * 1000).toISOString().slice(0, 10),
    groupBy: 'run',
    runIds,
  })
  return new Map(
    [...groups].map(([runId, group]) => {
      const tokens = totalTokens(group.tokens) || null
      return [runId, { tokens, cost: pricedCost(group) }]
    })
  )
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
    if (query.issueId) {
      const issue = await prisma.issue.findFirst({
        where: { tenantId, id: query.issueId },
        select: { projectId: true },
      })
      if (
        !issue ||
        (issue.projectId && !readableProjectIds.includes(issue.projectId))
      ) {
        return { data: null, error: getError('projects/issue-not-found') }
      }
    }
    if (query.goalId) {
      const goal = await prisma.goal.findFirst({
        where: { tenantId, id: query.goalId },
        select: { projectId: true },
      })
      if (!goal || !readableProjectIds.includes(goal.projectId)) {
        return { data: null, error: getError('projects/goal-not-found') }
      }
    }
  }

  const now = nowUnixSeconds()
  const since = query.since
  const until = query.until ?? new Date(now * 1000).toISOString().slice(0, 10)
  const groupBy = query.groupBy ?? 'model'

  const [aggregated, snapshots, accounts] = await Promise.all([
    aggregateUsage(tenantId, {
      since,
      until,
      groupBy,
      projectId: query.projectId,
      projectIds: readableProjectIds,
      runId: query.runId,
      issueId: query.issueId,
      goalId: query.goalId,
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

  const groups: UsageSummaryGroup[] = [...aggregated.entries()].map(
    ([key, g]) => {
      const hasPriced = g.reportedCount > 0 || g.calculatedCount > 0
      const singleCurrency =
        g.currencies.size === 1 ? [...g.currencies][0]! : null
      const cost = pricedCost(g)
      const costBasis: CostBasis =
        !hasPriced || !singleCurrency
          ? 'unknown'
          : g.reportedCount > 0 && g.calculatedCount > 0
            ? 'mixed'
            : g.reportedCount > 0
              ? 'reported'
              : 'api-equivalent'
      return {
        key,
        ...g.tokens,
        completeness: g.completeness,
        incompleteReasons: g.incompleteReasons,
        incompleteExecutions: g.incompleteExecutions,
        cost: cost?.amount ?? null,
        costBasis,
        currency: cost?.currency ?? null,
        unpricedObservations: g.unpriced,
        cacheHitRate: cacheHitRateOf(
          g.tokens.inputTokens,
          g.tokens.cachedInputTokens
        ),
        cacheSavings:
          g.cacheSavings === null ? null : g.cacheSavings.toNumber(),
      }
    }
  )

  return {
    data: {
      since,
      until,
      groupBy,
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
