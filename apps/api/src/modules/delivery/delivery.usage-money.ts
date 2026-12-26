/**
 * What a request is worth and what was paid for it. Every screen, report and
 * tool shows a result of this file. The API-price value, the cash and the
 * subscription share answer three questions and are never added together.
 */
import type { UsageCashState, UsageMissingRate } from '@876/projects'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { parseStoredPricingRules } from '../ai-catalog/sources/pricing.js'

export const ZERO = new Prisma.Decimal(0)
const MILLION = new Prisma.Decimal(1_000_000)
type Decimal = Prisma.Decimal
type UsageDb = Prisma.TransactionClient | typeof prisma

export type UsageRecordRow = Prisma.UsageObservationGetPayload<object>
export type PricingRow = Prisma.AiModelRoutePricingGetPayload<object>

export type PricingRoute = {
  key: string
  kind: string | null
  gatewayProviderKey: string | null
}

/** What the money of a record depends on. */
export type PricedRecord = Pick<
  UsageRecordRow,
  | 'executionId'
  | 'modelKey'
  | 'grain'
  | 'speed'
  | 'funding'
  | 'observedAt'
  | 'inputTokens'
  | 'cachedInputTokens'
  | 'cacheWrite5mTokens'
  | 'cacheWrite1hTokens'
  | 'outputTokens'
  | 'webSearchRequests'
  | 'billedCost'
  | 'billedCurrency'
>

/** The price rows of the models in a set of records. */
export type PriceBook = {
  rowsFor(record: PricedRecord): readonly PricingRow[]
  /** The speed that the launch chose, for a record that does not name one. */
  launchSpeed(record: PricedRecord): 'fast' | null
}

/** Rates per million tokens, and per web search. */
export type RequestRates = {
  input: Decimal
  output: Decimal
  cachedInput: Decimal
  cacheWrite5m: Decimal
  cacheWrite1h: Decimal
  webSearch: Decimal | null
  currency: string
  pricingId: string
}

function rowAt(
  rows: readonly PricingRow[],
  observedAt: bigint,
  serviceTier: 'fast' | null
): PricingRow | null {
  let newest: PricingRow | null = null
  for (const row of rows) {
    if ((row.serviceTier ?? null) !== serviceTier) continue
    if (row.effectiveFrom > observedAt) continue
    if (row.effectiveTo !== null && observedAt >= row.effectiveTo) continue
    if (!newest || row.effectiveFrom > newest.effectiveFrom) newest = row
  }
  return newest
}

/** Rates at the request's time, tier and speed. Null when the model has no price. */
export function ratesFor(
  record: PricedRecord,
  prices: PriceBook
): RequestRates | null {
  const rows = prices.rowsFor(record)
  const fast =
    record.speed === null
      ? prices.launchSpeed(record) === 'fast'
      : record.speed === 'fast'
  const row =
    (fast ? rowAt(rows, record.observedAt, 'fast') : null) ??
    rowAt(rows, record.observedAt, null)
  if (!row?.inputPerMillion || !row.outputPerMillion) return null
  // The input of a turn or a session is a sum over requests, so it says nothing
  // about the size of any one of them.
  const tier =
    record.grain === 'request'
      ? parseStoredPricingRules(row.pricingRules).findLast(
          (rule) => rule.above < (record.inputTokens ?? 0)
        )
      : undefined
  const pick = (rate: string | number | undefined, base: Decimal | null) =>
    rate !== undefined ? new Prisma.Decimal(rate) : base
  const input = pick(tier?.input, row.inputPerMillion) ?? row.inputPerMillion
  const cacheWrite5m = pick(tier?.cacheWrite, row.cacheWritePerMillion) ?? input
  return {
    input,
    output: pick(tier?.output, row.outputPerMillion) ?? row.outputPerMillion,
    cachedInput: pick(tier?.cacheRead, row.cachedInputPerMillion) ?? input,
    cacheWrite5m,
    cacheWrite1h:
      pick(tier?.cacheWrite1h, row.cacheWrite1hPerMillion) ?? cacheWrite5m,
    webSearch: row.webSearchPerRequest,
    currency: row.currency,
    pricingId: row.id,
  }
}

/** Null for a record without a price, or without an input or output count. */
export function apiValueOf(
  record: PricedRecord,
  rates: RequestRates | null
): Decimal | null {
  if (!rates || record.inputTokens === null || record.outputTokens === null)
    return null
  const cached = record.cachedInputTokens ?? 0
  const written5m = record.cacheWrite5mTokens ?? 0
  const written1h = record.cacheWrite1hTokens ?? 0
  // Input holds the cache, and output holds reasoning: each token is charged once.
  const uncached = Math.max(
    0,
    record.inputTokens - cached - written5m - written1h
  )
  return rates.input
    .mul(uncached)
    .add(rates.cachedInput.mul(cached))
    .add(rates.cacheWrite5m.mul(written5m))
    .add(rates.cacheWrite1h.mul(written1h))
    .add(rates.output.mul(record.outputTokens))
    .div(MILLION)
    .add(rates.webSearch?.mul(record.webSearchRequests ?? 0) ?? ZERO)
}

/** What cache reads saved, less what cache writes cost above plain input. Can be negative. */
export function cacheSavingsOf(
  record: PricedRecord,
  rates: RequestRates
): Decimal {
  return rates.input
    .sub(rates.cachedInput)
    .mul(record.cachedInputTokens ?? 0)
    .sub(
      rates.cacheWrite5m.sub(rates.input).mul(record.cacheWrite5mTokens ?? 0)
    )
    .sub(
      rates.cacheWrite1h.sub(rates.input).mul(record.cacheWrite1hTokens ?? 0)
    )
    .div(MILLION)
}

export type Cash =
  /** Nothing was paid beyond a subscription. */
  | { state: 'none' }
  | { state: 'billed' | 'estimated'; amount: Decimal; currency: string }
  | { state: 'unknown' }

/** `price` is what the request costs where it was paid: a gateway has its own prices. */
export function cashOf(
  record: PricedRecord,
  price: Decimal | null,
  currency: string | null
): Cash {
  switch (record.funding) {
    case 'subscription':
    case 'local':
      return { state: 'none' }
    case 'api':
    case 'gateway':
    case 'credits':
      if (record.billedCost !== null)
        return {
          state: 'billed',
          amount: record.billedCost,
          currency: record.billedCurrency ?? 'USD',
        }
      return price === null || currency === null
        ? { state: 'unknown' }
        : { state: 'estimated', amount: price, currency }
    default:
      return { state: 'unknown' }
  }
}

/** The money of one record, calculated once for every total that it is in. */
export type RequestMoney = {
  apiValue: Decimal | null
  currency: string | null
  cacheSavings: Decimal | null
  cash: Cash
  missingRates: UsageMissingRate[]
}

export type PriceBooks = {
  /** The developer's own prices, for the API-price value. */
  api: PriceBook
  /** The prices where the request was paid, for estimated cash. */
  paid: PriceBook
}

export function moneyOf(record: PricedRecord, books: PriceBooks): RequestMoney {
  const rates = ratesFor(record, books.api)
  const apiValue = apiValueOf(record, rates)
  const paidRates = ratesFor(record, books.paid)
  return {
    apiValue,
    currency: apiValue === null ? null : rates!.currency,
    cacheSavings: apiValue === null ? null : cacheSavingsOf(record, rates!),
    cash: cashOf(
      record,
      apiValueOf(record, paidRates),
      paidRates?.currency ?? null
    ),
    missingRates:
      apiValue !== null &&
      rates!.webSearch === null &&
      (record.webSearchRequests ?? 0) > 0
        ? ['web-search']
        : [],
  }
}

/** The money of a group of records, or a part of such a group. */
export type MoneyTotals = {
  requests: number
  /** Null when no request has a price, or when their currencies differ. */
  apiValue: Decimal | null
  /** The currency of `apiValue` and `cacheSavings`. */
  currency: string | null
  cacheSavings: Decimal | null
  cash: Decimal | null
  cashCurrency: string | null
  cashState: UsageCashState
  /** The part of `cash` that was charged; the rest is estimated. */
  billedCash: Decimal | null
  unpricedRequests: number
  unknownFundingRequests: number
  missingRates: UsageMissingRate[]
}

function only(currencies: ReadonlySet<string>): string | null {
  return currencies.size === 1 ? [...currencies][0]! : null
}

/**
 * The one way to add money up, from requests, days or groups. Amounts in
 * different currencies are not added: the sum is then null.
 */
export function sumMoney(parts: Iterable<MoneyTotals>): MoneyTotals {
  let requests = 0
  let apiValue = ZERO
  let cacheSavings = ZERO
  let cash = ZERO
  let billedCash = ZERO
  let unpricedRequests = 0
  let unknownFundingRequests = 0
  let canAddValue = true
  let canAddCash = true
  const currencies = new Set<string>()
  const cashCurrencies = new Set<string>()
  const paid = new Set<'billed' | 'estimated'>()
  let cashKnown = false
  const missingRates = new Set<UsageMissingRate>()
  for (const part of parts) {
    requests += part.requests
    unpricedRequests += part.unpricedRequests
    unknownFundingRequests += part.unknownFundingRequests
    for (const rate of part.missingRates) missingRates.add(rate)
    if (part.apiValue !== null) {
      apiValue = apiValue.add(part.apiValue)
      cacheSavings = cacheSavings.add(part.cacheSavings ?? ZERO)
      currencies.add(part.currency!)
    } else if (part.requests > part.unpricedRequests) canAddValue = false
    if (part.cashState === 'unknown') continue
    cashKnown = true
    if (part.cashState === 'none') continue
    if (part.cashState !== 'estimated') paid.add('billed')
    if (part.cashState !== 'billed') paid.add('estimated')
    if (part.cash === null) canAddCash = false
    else {
      cash = cash.add(part.cash)
      billedCash = billedCash.add(part.billedCash ?? ZERO)
      cashCurrencies.add(part.cashCurrency!)
    }
  }
  const currency = canAddValue ? only(currencies) : null
  canAddCash &&= cashKnown && cashCurrencies.size <= 1
  return {
    requests,
    apiValue: currency === null ? null : apiValue,
    currency,
    cacheSavings: currency === null ? null : cacheSavings,
    cash: canAddCash ? cash : null,
    cashCurrency: canAddCash ? only(cashCurrencies) : null,
    cashState: !cashKnown
      ? 'unknown'
      : paid.size === 0
        ? 'none'
        : paid.size > 1 || !canAddCash
          ? 'mixed'
          : [...paid][0]!,
    billedCash: canAddCash ? billedCash : null,
    unpricedRequests,
    unknownFundingRequests,
    missingRates: [...missingRates].sort(),
  }
}

/** The money of single requests, added up. */
export function addMoney(requests: Iterable<RequestMoney>): MoneyTotals {
  return sumMoney(
    Array.from(requests, ({ cash, ...request }) => ({
      ...request,
      requests: 1,
      unpricedRequests: request.apiValue === null ? 1 : 0,
      unknownFundingRequests: cash.state === 'unknown' ? 1 : 0,
      cashState: cash.state,
      cash: 'amount' in cash ? cash.amount : null,
      cashCurrency: 'currency' in cash ? cash.currency : null,
      billedCash: cash.state === 'billed' ? cash.amount : null,
    }))
  )
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** `fast` only when the launch configuration says so; every other tier has the standard price. */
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

/** A route that sells several developers' models, with prices of its own. */
export function isGatewayRoute(
  route: PricingRoute | null,
  developerProviderKey: string | null
): route is PricingRoute & { gatewayProviderKey: string } {
  if (!route) return false
  if (route.kind === 'native' || route.kind === 'subscription') return false
  if (!route.gatewayProviderKey) return false
  return route.gatewayProviderKey !== developerProviderKey
}

/** What pricing needs of the execution that a record belongs to. */
export type PricedExecution = {
  id: string
  routeKey: string | null
  runtimeConfiguration: unknown
}

/** Loads every price that these records can need, in three queries. */
export async function loadPriceBooks(
  records: readonly Pick<UsageRecordRow, 'modelKey'>[],
  executions: readonly PricedExecution[],
  db: UsageDb = prisma
): Promise<PriceBooks> {
  const modelKeys = [...new Set(records.flatMap((row) => row.modelKey ?? []))]
  const routeKeys = [
    ...new Set(executions.flatMap((execution) => execution.routeKey ?? [])),
  ]
  const [models, routes] = await Promise.all([
    modelKeys.length > 0
      ? db.aiModel.findMany({
          where: { key: { in: modelKeys } },
          select: { key: true, providerKey: true },
        })
      : [],
    routeKeys.length > 0
      ? db.aiRoute.findMany({
          where: { key: { in: routeKeys } },
          select: { key: true, kind: true, gatewayProviderKey: true },
        })
      : [],
  ])
  const developerOf = new Map(models.map((row) => [row.key, row.providerKey]))
  const routeByKey = new Map(routes.map((row) => [row.key, row]))
  const directRoutes = models.flatMap((row) =>
    row.providerKey ? [`direct:${row.providerKey}`] : []
  )
  const rows =
    modelKeys.length > 0
      ? await db.aiModelRoutePricing.findMany({
          where: {
            modelKey: { in: modelKeys },
            routeKey: { in: [...new Set([...directRoutes, ...routeKeys])] },
          },
        })
      : []
  const byModelRoute = new Map<string, PricingRow[]>()
  for (const row of rows) {
    const key = `${row.modelKey}\0${row.routeKey}`
    const list = byModelRoute.get(key)
    if (list) list.push(row)
    else byModelRoute.set(key, [row])
  }
  const executionOf = new Map(
    executions.map((execution) => [
      execution.id,
      {
        route: execution.routeKey
          ? (routeByKey.get(execution.routeKey) ?? null)
          : null,
        speed: executionServiceTier(execution.runtimeConfiguration),
      },
    ])
  )
  const launchSpeed = (record: PricedRecord) =>
    executionOf.get(record.executionId)?.speed ?? null
  const rowsOf = (record: PricedRecord, routeKey: string) =>
    byModelRoute.get(`${record.modelKey}\0${routeKey}`) ?? []
  const directRows = (record: PricedRecord) => {
    const developer = record.modelKey ? developerOf.get(record.modelKey) : null
    return developer ? rowsOf(record, `direct:${developer}`) : []
  }
  return {
    api: { launchSpeed, rowsFor: directRows },
    paid: {
      launchSpeed,
      rowsFor(record) {
        const route = executionOf.get(record.executionId)?.route ?? null
        const developer = record.modelKey
          ? (developerOf.get(record.modelKey) ?? null)
          : null
        return isGatewayRoute(route, developer)
          ? rowsOf(record, route.key)
          : directRows(record)
      },
    },
  }
}
