import { Prisma } from '../../../db/generated/prisma/client.js'
import { getLogger } from '../../../platform/logger.js'
import { generateId } from '../../../platform/ids.js'
import {
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../../platform/timestamps.js'
import * as repository from '../ai-catalog.repository.js'
import {
  fetchLiteLlmPrices,
  liteLlmPriceKey,
  type LiteLlmPrice,
  type LiteLlmPrices,
} from './litellm.js'
import {
  decimalEq,
  MODELS_DEV_PRICING_SOURCE,
  parseStoredPricingRules,
  type ContextPricingRule,
} from './pricing.js'

const log = getLogger('ai-catalog-extra-rates')

export const LITELLM_SOURCE_KEY = 'litellm'
/** Its documented one-hour write is twice the input price. */
const DERIVED_PROVIDER = 'anthropic'
const DERIVED_FACTOR = 2
const CACHE_WRITE_1H = 'cacheWrite1h'

type RateValue = Prisma.Decimal | string | number
type PricingRow = Awaited<
  ReturnType<typeof repository.findModelRoutePricingBySources>
>[number]
type Offering = {
  providerKey: string
  modelKey: string
  rawModelIdentifier: string
}

type ExtraRates = {
  cacheWrite1hPerMillion: Prisma.Decimal | null
  webSearchPerRequest: Prisma.Decimal | null
  derivedRates: string[]
  pricingRules: ContextPricingRule[]
}

export type ExtraRatesPlan = {
  updates: { id: string; rates: ExtraRates }[]
  /** Open rows that end now, with the rates of the row that follows them. */
  replacements: { row: PricingRow; rates: ExtraRates }[]
  unchanged: number
  /** Models whose input price differs between the file and the price list. */
  mismatched: string[]
}

function tripleKey(row: PricingRow): string {
  return `${row.modelKey}\0${row.routeKey}\0${row.serviceTier ?? ''}`
}

function storedRates(row: PricingRow): ExtraRates {
  return {
    cacheWrite1hPerMillion: row.cacheWrite1hPerMillion,
    webSearchPerRequest: row.webSearchPerRequest,
    derivedRates: row.derivedRates,
    pricingRules: parseStoredPricingRules(row.pricingRules),
  }
}

/**
 * The rates of one row: from the file, else what is stored, else calculated.
 * `file` is given only when its input price is the row's.
 */
function nextRates(
  row: PricingRow,
  file: LiteLlmPrice | null,
  webSearch: Prisma.Decimal | null
): ExtraRates {
  const stored = storedRates(row)
  const canDerive = row.providerKey === DERIVED_PROVIDER
  const wasDerived = stored.derivedRates.includes(CACHE_WRITE_1H)
  let derived = false
  const derive = (
    input: RateValue | null | undefined
  ): Prisma.Decimal | null => {
    if (!canDerive || input === null || input === undefined) return null
    derived = true
    return new Prisma.Decimal(input).mul(DERIVED_FACTOR)
  }
  const pick = (
    fromFile: Prisma.Decimal | null | undefined,
    fromRow: RateValue | null | undefined,
    input: RateValue | null | undefined
  ): Prisma.Decimal | null => {
    if (fromFile) return fromFile
    if (fromRow !== null && fromRow !== undefined && !wasDerived)
      return new Prisma.Decimal(fromRow)
    return (
      derive(input) ??
      (fromRow === null || fromRow === undefined
        ? null
        : new Prisma.Decimal(fromRow))
    )
  }

  const cacheWrite1hPerMillion = pick(
    file?.cacheWrite1h,
    stored.cacheWrite1hPerMillion,
    row.inputPerMillion
  )
  const pricingRules = stored.pricingRules.map((rule) => {
    const rate = pick(
      file?.cacheWrite1hAbove.get(rule.above),
      rule.cacheWrite1h,
      rule.input
    )
    return rate ? { ...rule, cacheWrite1h: rate.toString() } : rule
  })
  return {
    cacheWrite1hPerMillion,
    webSearchPerRequest: webSearch ?? stored.webSearchPerRequest,
    derivedRates: [
      ...stored.derivedRates.filter((name) => name !== CACHE_WRITE_1H),
      ...(derived ? [CACHE_WRITE_1H] : []),
    ],
    pricingRules,
  }
}

type Change = 'none' | 'fill' | 'change'

function changeOf(row: PricingRow, next: ExtraRates): Change {
  const before = storedRates(row)
  const pairs: [RateValue | null, RateValue | null][] = [
    [before.cacheWrite1hPerMillion, next.cacheWrite1hPerMillion],
    [before.webSearchPerRequest, next.webSearchPerRequest],
    ...before.pricingRules.map(
      (rule, i): [RateValue | null, RateValue | null] => [
        rule.cacheWrite1h ?? null,
        next.pricingRules[i]?.cacheWrite1h ?? null,
      ]
    ),
  ]
  const differs = pairs.filter(([a, b]) => !decimalEq(a, b))
  if (differs.some(([a]) => a !== null)) return 'change'
  if (differs.length > 0) return 'fill'
  return before.derivedRates.join() === next.derivedRates.join()
    ? 'none'
    : 'fill'
}

/** A closed row keeps every rate it has; only what was unknown is filled. */
function fillOnly(row: PricingRow, next: ExtraRates): ExtraRates {
  const before = storedRates(row)
  const hadWrite =
    before.cacheWrite1hPerMillion !== null ||
    before.pricingRules.some((rule) => rule.cacheWrite1h !== undefined)
  return {
    ...(hadWrite
      ? {
          cacheWrite1hPerMillion: before.cacheWrite1hPerMillion,
          pricingRules: before.pricingRules,
          derivedRates: before.derivedRates,
        }
      : next),
    webSearchPerRequest: before.webSearchPerRequest ?? next.webSearchPerRequest,
  }
}

/**
 * What the refresh writes. A rate that was unknown is filled in the row, also
 * in earlier rows with the same input price, because those amounts were never
 * right. A rate that had another value starts a new dated row.
 */
export function planExtraRates(input: {
  rows: readonly PricingRow[]
  offerings: readonly Offering[]
  /** Null when the file could not be read, or did not change. */
  prices: LiteLlmPrices | null
  now: bigint
}): ExtraRatesPlan {
  const plan: ExtraRatesPlan = {
    updates: [],
    replacements: [],
    unchanged: 0,
    mismatched: [],
  }
  const idsOf = new Map<string, string[]>()
  for (const offering of input.offerings) {
    const key = `${offering.providerKey}\0${offering.modelKey}`
    const ids = idsOf.get(key) ?? []
    ids.push(offering.rawModelIdentifier)
    idsOf.set(key, ids)
  }
  /** The model's entry in the file, tried under each id that it is offered as. */
  const fileEntry = (open: PricingRow): LiteLlmPrice | null => {
    if (!input.prices || !open.providerKey) return null
    const ids = idsOf.get(`${open.providerKey}\0${open.modelKey}`) ?? []
    const entries = [open.modelKey, ...ids.sort()].flatMap(
      (id) => input.prices!.get(liteLlmPriceKey(open.providerKey!, id)) ?? []
    )
    const match = entries.find((entry) =>
      decimalEq(entry.input, open.inputPerMillion)
    )
    if (!match && entries.length > 0) plan.mismatched.push(open.modelKey)
    return match ?? null
  }

  const openByTriple = new Map<string, PricingRow>()
  const byModel = new Map<string, LiteLlmPrice | null>()
  for (const row of input.rows) {
    if (row.effectiveTo !== null) continue
    openByTriple.set(tripleKey(row), row)
    if (row.serviceTier === null)
      byModel.set(`${row.modelKey}\0${row.routeKey}`, fileEntry(row))
  }

  for (const row of input.rows) {
    const open = openByTriple.get(tripleKey(row))
    // The file has the standard prices. A search costs the same at any speed.
    const file = byModel.get(`${row.modelKey}\0${row.routeKey}`) ?? null
    const samePrice =
      open !== undefined && decimalEq(row.inputPerMillion, open.inputPerMillion)
    const usable = file && samePrice ? file : null
    const next = nextRates(
      row,
      row.serviceTier === null ? usable : null,
      usable?.webSearch ?? null
    )
    if (row.effectiveTo !== null) {
      const filled = fillOnly(row, next)
      if (changeOf(row, filled) === 'none') plan.unchanged += 1
      else plan.updates.push({ id: row.id, rates: filled })
      continue
    }
    const change = changeOf(row, next)
    if (change === 'none') plan.unchanged += 1
    else if (change === 'fill' || row.effectiveFrom >= input.now)
      plan.updates.push({ id: row.id, rates: next })
    else plan.replacements.push({ row, rates: next })
  }
  plan.mismatched = [...new Set(plan.mismatched)].sort()
  return plan
}

export type ExtraRatesSummary = {
  file: 'read' | 'not-modified' | 'failed'
  updated: number
  replaced: number
  unchanged: number
  mismatched: string[]
}

const asRules = (rules: ContextPricingRule[]) =>
  rules as unknown as Prisma.InputJsonValue

/** Runs after the price list. Without the file, calculated rates are still filled. */
export async function syncExtraRates(
  options: { now?: bigint; fetcher?: typeof fetch } = {}
): Promise<ExtraRatesSummary> {
  const now = options.now ?? toDbUnixSeconds(nowUnixSeconds())
  const source = await repository.ensureCatalogSource({
    id: generateId('aiCatalogSource'),
    key: LITELLM_SOURCE_KEY,
    name: 'LiteLLM',
    type: 'aggregator',
    enabled: true,
    priority: 0,
    createdAt: now,
    updatedAt: now,
  })
  const lastRead = source.lastSuccessfulSyncAt
  const known = await repository.findOpenModelRoutePricingBySources([
    MODELS_DEV_PRICING_SOURCE,
  ])
  // A row that the last read did not see needs the file even when it is unchanged.
  const allSeen =
    lastRead !== null && known.every((row) => row.createdAt < lastRead)

  let file: Awaited<ReturnType<typeof fetchLiteLlmPrices>> | null = null
  try {
    file = await fetchLiteLlmPrices({
      etag: allSeen ? source.etag : null,
      fetcher: options.fetcher,
    })
  } catch (error) {
    log.warn({ err: error }, 'ai_catalog_litellm_fetch_failed')
  }

  const plan = await repository.withCatalogTransaction(async () => {
    const [rows, offerings] = await Promise.all([
      repository.findModelRoutePricingBySources([MODELS_DEV_PRICING_SOURCE]),
      repository.findProviderModelsBySources([MODELS_DEV_PRICING_SOURCE]),
    ])
    const planned = planExtraRates({
      rows,
      offerings,
      prices: file?.status === 'ok' ? file.prices : null,
      now,
    })
    for (const { id, rates } of planned.updates)
      await repository.updateModelRoutePricingRates(id, {
        ...rates,
        pricingRules: asRules(rates.pricingRules),
      })
    await repository.closeModelRoutePricingRows(
      planned.replacements.map(({ row }) => row.id),
      now
    )
    await repository.createModelRoutePricingMany(
      planned.replacements.map(({ row, rates }) => ({
        ...row,
        ...rates,
        pricingRules: asRules(rates.pricingRules),
        id: generateId('aiModelRoutePricing'),
        effectiveFrom: now,
        effectiveTo: null,
        createdAt: now,
      }))
    )
    if (file)
      await repository.updateCatalogSourceSyncState(LITELLM_SOURCE_KEY, {
        ...(file.status === 'ok'
          ? { etag: file.etag, contentHash: file.contentHash }
          : {}),
        lastCheckedAt: now,
        lastSyncAt: now,
        lastSuccessfulSyncAt: now,
        updatedAt: now,
      })
    return planned
  })

  if (plan.mismatched.length > 0)
    log.warn({ models: plan.mismatched }, 'ai_catalog_litellm_price_mismatch')
  return {
    file:
      file === null ? 'failed' : file.status === 'ok' ? 'read' : 'not-modified',
    updated: plan.updates.length,
    replaced: plan.replacements.length,
    unchanged: plan.unchanged,
    mismatched: plan.mismatched,
  }
}
