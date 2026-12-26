import { Prisma } from '../../../db/generated/prisma/client.js'
import { generateId } from '../../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../../platform/timestamps.js'
import * as repository from '../ai-catalog.repository.js'

const MILLION = new Prisma.Decimal(1_000_000)

export const MODELS_DEV_PRICING_SOURCE = 'models-dev'
export const OPENROUTER_PRICING_SOURCE = 'openrouter'
const DEFAULT_PRICING_SOURCES = [
  MODELS_DEV_PRICING_SOURCE,
  OPENROUTER_PRICING_SOURCE,
] as const

export type PricingSourceKey = (typeof DEFAULT_PRICING_SOURCES)[number]

export type ContextPricingRule = {
  type: 'context'
  above: number
  input?: string | number
  output?: string | number
  cacheRead?: string | number
  cacheWrite?: string | number
  cacheWrite1h?: string | number
}

export type DesiredPricingRow = {
  modelKey: string
  routeKey: string
  providerKey: string | null
  serviceTier: 'fast' | null
  inputPerMillion: Prisma.Decimal
  outputPerMillion: Prisma.Decimal
  cachedInputPerMillion: Prisma.Decimal | null
  cacheWritePerMillion: Prisma.Decimal | null
  reasoningPerMillion: Prisma.Decimal | null
  pricingRules: ContextPricingRule[]
  currency: string
  sourceKey: PricingSourceKey
}

export type SyncListPricesOptions = {
  apply: boolean
  now?: bigint
  sourceKey?: PricingSourceKey
}

export type SyncListPricesResult = {
  opened: number
  closed: number
  unchanged: number
  skippedNoPrice: number
}

type ProviderModelRow = {
  providerKey: string
  modelKey: string
  rawModelIdentifier: string
  status: string
  sourceKey: string | null
  metadata: unknown
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toNonNegativeDecimal(value: unknown): Prisma.Decimal | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null
    return new Prisma.Decimal(value)
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed === '') return null
    try {
      const dec = new Prisma.Decimal(trimmed)
      if (!dec.isFinite() || dec.isNegative()) return null
      return dec
    } catch {
      return null
    }
  }
  if (value instanceof Prisma.Decimal) {
    return value.isFinite() && !value.isNegative() ? value : null
  }
  return null
}

function parseOpenRouterPerMillion(value: unknown): Prisma.Decimal | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed === '' || trimmed === '-1') return null
  try {
    const dec = new Prisma.Decimal(trimmed)
    if (!dec.isFinite() || dec.isNegative()) return null
    return dec.mul(MILLION)
  } catch {
    return null
  }
}

export function decimalEq(
  a: Prisma.Decimal | string | number | null | undefined,
  b: Prisma.Decimal | string | number | null | undefined
): boolean {
  if (a == null && b == null) return true
  if (a == null || b == null) return false
  try {
    const decA = a instanceof Prisma.Decimal ? a : new Prisma.Decimal(a)
    const decB = b instanceof Prisma.Decimal ? b : new Prisma.Decimal(b)
    return decA.eq(decB)
  } catch {
    return false
  }
}

function buildContextRuleFromCost(
  above: number,
  raw: Record<string, unknown>
): ContextPricingRule | null {
  if (!Number.isFinite(above) || above < 0) return null
  const input = toNonNegativeDecimal(raw['input'])
  const output = toNonNegativeDecimal(raw['output'])
  const cacheRead = toNonNegativeDecimal(raw['cache_read'] ?? raw['cacheRead'])
  const cacheWrite = toNonNegativeDecimal(
    raw['cache_write'] ?? raw['cacheWrite']
  )
  const cacheWrite1h = toNonNegativeDecimal(raw['cacheWrite1h'])
  if (!input && !output && !cacheRead && !cacheWrite) return null
  const rule: ContextPricingRule = {
    type: 'context',
    above: Math.trunc(above),
  }
  if (input) rule.input = input.toString()
  if (output) rule.output = output.toString()
  if (cacheRead) rule.cacheRead = cacheRead.toString()
  if (cacheWrite) rule.cacheWrite = cacheWrite.toString()
  if (cacheWrite1h) rule.cacheWrite1h = cacheWrite1h.toString()
  return rule
}

export function extractModelsDevPricingRules(
  cost: Record<string, unknown>
): ContextPricingRule[] {
  const byAbove = new Map<number, ContextPricingRule>()

  const tiers = cost['tiers']
  if (Array.isArray(tiers)) {
    for (const entry of tiers) {
      if (!isPlainRecord(entry)) continue
      const tier = entry['tier']
      if (!isPlainRecord(tier)) continue
      if (tier['type'] !== 'context') continue
      const size = tier['size']
      if (typeof size !== 'number' || !Number.isFinite(size)) continue
      const rule = buildContextRuleFromCost(size, entry)
      if (rule) byAbove.set(rule.above, rule)
    }
  }

  const over200k = cost['context_over_200k']
  if (isPlainRecord(over200k) && !byAbove.has(200_000)) {
    const rule = buildContextRuleFromCost(200_000, over200k)
    if (rule) byAbove.set(rule.above, rule)
  }

  return [...byAbove.values()].sort((a, b) => a.above - b.above)
}

export function parseStoredPricingRules(raw: unknown): ContextPricingRule[] {
  if (!Array.isArray(raw)) return []
  const byAbove = new Map<number, ContextPricingRule>()
  for (const entry of raw) {
    if (!isPlainRecord(entry)) continue
    if (entry['type'] !== 'context') continue
    const above = entry['above']
    if (typeof above !== 'number' || !Number.isFinite(above)) continue
    const rule = buildContextRuleFromCost(above, entry)
    if (rule) byAbove.set(rule.above, rule)
  }
  return [...byAbove.values()].sort((a, b) => a.above - b.above)
}

/** Compares the rates of the price list; `extra-rates.ts` owns the one-hour write. */
export function pricingRulesEqual(a: unknown, b: unknown): boolean {
  const rulesA = parseStoredPricingRules(a)
  const rulesB = parseStoredPricingRules(b)
  if (rulesA.length !== rulesB.length) return false
  for (let i = 0; i < rulesA.length; i += 1) {
    const left = rulesA[i]!
    const right = rulesB[i]!
    if (left.type !== right.type || left.above !== right.above) return false
    if (!decimalEq(left.input, right.input)) return false
    if (!decimalEq(left.output, right.output)) return false
    if (!decimalEq(left.cacheRead, right.cacheRead)) return false
    if (!decimalEq(left.cacheWrite, right.cacheWrite)) return false
  }
  return true
}

function buildModelsDevRow(
  offering: ProviderModelRow,
  cost: Record<string, unknown>,
  serviceTier: 'fast' | null
): DesiredPricingRow | null {
  const inputPerMillion = toNonNegativeDecimal(cost['input'])
  const outputPerMillion = toNonNegativeDecimal(cost['output'])
  if (!inputPerMillion || !outputPerMillion) return null

  return {
    modelKey: offering.modelKey,
    routeKey: `direct:${offering.providerKey}`,
    providerKey: offering.providerKey,
    serviceTier,
    inputPerMillion,
    outputPerMillion,
    cachedInputPerMillion: toNonNegativeDecimal(cost['cache_read']),
    cacheWritePerMillion: toNonNegativeDecimal(cost['cache_write']),
    reasoningPerMillion: toNonNegativeDecimal(cost['reasoning']),
    pricingRules: extractModelsDevPricingRules(cost),
    currency: 'USD',
    sourceKey: MODELS_DEV_PRICING_SOURCE,
  }
}

export function extractModelsDevPricing(
  offering: ProviderModelRow
): DesiredPricingRow[] {
  if (!isPlainRecord(offering.metadata)) return []
  const rows: DesiredPricingRow[] = []

  const cost = offering.metadata['cost']
  if (isPlainRecord(cost)) {
    const standard = buildModelsDevRow(offering, cost, null)
    if (standard) rows.push(standard)
  }

  const fastCost = offering.metadata['fastCost']
  if (isPlainRecord(fastCost)) {
    const fast = buildModelsDevRow(offering, fastCost, 'fast')
    if (fast) rows.push(fast)
  }

  return rows
}

export function extractOpenRouterPricing(
  offering: ProviderModelRow
): DesiredPricingRow[] {
  if (!isPlainRecord(offering.metadata)) return []
  const pricing = offering.metadata['pricing']
  if (!isPlainRecord(pricing)) return []

  const inputPerMillion = parseOpenRouterPerMillion(pricing['prompt'])
  const outputPerMillion = parseOpenRouterPerMillion(pricing['completion'])
  if (!inputPerMillion || !outputPerMillion) return []

  return [
    {
      modelKey: offering.modelKey,
      routeKey: 'openrouter',
      providerKey: offering.providerKey,
      serviceTier: null,
      inputPerMillion,
      outputPerMillion,
      cachedInputPerMillion: parseOpenRouterPerMillion(
        pricing['input_cache_read']
      ),
      cacheWritePerMillion: parseOpenRouterPerMillion(
        pricing['input_cache_write']
      ),
      reasoningPerMillion: parseOpenRouterPerMillion(
        pricing['internal_reasoning']
      ),
      pricingRules: [],
      currency: 'USD',
      sourceKey: OPENROUTER_PRICING_SOURCE,
    },
  ]
}

function pricingTripleKey(
  modelKey: string,
  routeKey: string,
  serviceTier: string | null
): string {
  return `${modelKey}\0${routeKey}\0${serviceTier ?? ''}`
}

/**
 * Whether the price list still says what the stored row says. The one-hour
 * write and the search price come from another file; `extra-rates.ts` compares
 * them and starts a new dated row when one of them changes.
 */
function pricingRowMatches(
  existing: {
    providerKey: string | null
    inputPerMillion: Prisma.Decimal | null
    outputPerMillion: Prisma.Decimal | null
    cachedInputPerMillion: Prisma.Decimal | null
    cacheWritePerMillion: Prisma.Decimal | null
    reasoningPerMillion: Prisma.Decimal | null
    pricingRules: unknown
    currency: string
  },
  incoming: DesiredPricingRow
): boolean {
  return (
    existing.currency === incoming.currency &&
    existing.providerKey === incoming.providerKey &&
    decimalEq(existing.inputPerMillion, incoming.inputPerMillion) &&
    decimalEq(existing.outputPerMillion, incoming.outputPerMillion) &&
    decimalEq(existing.cachedInputPerMillion, incoming.cachedInputPerMillion) &&
    decimalEq(existing.cacheWritePerMillion, incoming.cacheWritePerMillion) &&
    decimalEq(existing.reasoningPerMillion, incoming.reasoningPerMillion) &&
    pricingRulesEqual(existing.pricingRules, incoming.pricingRules)
  )
}

function sortOfferingsDeterministically<T extends ProviderModelRow>(
  offerings: readonly T[]
): T[] {
  return [...offerings].sort((a, b) => {
    const aActive = a.status === 'active' ? 0 : 1
    const bActive = b.status === 'active' ? 0 : 1
    if (aActive !== bActive) return aActive - bActive
    const aExact = a.rawModelIdentifier === a.modelKey ? 0 : 1
    const bExact = b.rawModelIdentifier === b.modelKey ? 0 : 1
    if (aExact !== bExact) return aExact - bExact
    const byProvider = a.providerKey.localeCompare(b.providerKey)
    if (byProvider !== 0) return byProvider
    return a.rawModelIdentifier.localeCompare(b.rawModelIdentifier)
  })
}

export async function syncListPrices(
  options: SyncListPricesOptions
): Promise<SyncListPricesResult> {
  const apply = options.apply
  const now = options.now ?? (toDbUnixSeconds(nowUnixSeconds()) as bigint)
  const sources: PricingSourceKey[] = options.sourceKey
    ? [options.sourceKey]
    : [...DEFAULT_PRICING_SOURCES]

  const [offerings, openRows, historicalTriples, providers] = await Promise.all(
    [
      repository.findProviderModelsBySources(sources),
      repository.findOpenModelRoutePricingBySources(sources),
      repository.findHistoricalModelRoutePricingTriples(sources),
      repository.findAllProviders(),
    ]
  )

  const providerNames = new Map(providers.map((p) => [p.key, p.name]))
  const desiredByTriple = new Map<string, DesiredPricingRow>()
  let skippedNoPrice = 0

  for (const offering of sortOfferingsDeterministically(offerings)) {
    const extracted =
      offering.sourceKey === MODELS_DEV_PRICING_SOURCE
        ? extractModelsDevPricing(offering)
        : offering.sourceKey === OPENROUTER_PRICING_SOURCE
          ? extractOpenRouterPricing(offering)
          : []

    if (extracted.length === 0) {
      skippedNoPrice += 1
      continue
    }

    for (const row of extracted) {
      const triple = pricingTripleKey(
        row.modelKey,
        row.routeKey,
        row.serviceTier
      )
      if (!desiredByTriple.has(triple)) {
        desiredByTriple.set(triple, row)
      }
    }
  }

  const openByTriple = new Map(
    openRows.map((row) => [
      pricingTripleKey(row.modelKey, row.routeKey, row.serviceTier),
      row,
    ])
  )
  const everExisted = new Set(
    historicalTriples.map((row) =>
      pricingTripleKey(row.modelKey, row.routeKey, row.serviceTier)
    )
  )

  const idsToClose: string[] = []
  const rowsToInsert: Prisma.AiModelRoutePricingCreateManyInput[] = []
  const directProvidersToEnsure = new Set<string>()
  let ensureOpenRouterRoute = false

  let opened = 0
  let closed = 0
  let unchanged = 0

  for (const [triple, desired] of desiredByTriple) {
    if (desired.sourceKey === MODELS_DEV_PRICING_SOURCE && desired.providerKey) {
      directProvidersToEnsure.add(desired.providerKey)
    } else if (desired.sourceKey === OPENROUTER_PRICING_SOURCE) {
      ensureOpenRouterRoute = true
    }

    const existing = openByTriple.get(triple) ?? null
    if (existing) {
      if (pricingRowMatches(existing, desired)) {
        unchanged += 1
        continue
      }
      idsToClose.push(existing.id)
      closed += 1
      rowsToInsert.push({
        id: generateId('aiModelRoutePricing'),
        modelKey: desired.modelKey,
        routeKey: desired.routeKey,
        providerKey: desired.providerKey,
        serviceTier: desired.serviceTier,
        pricingRules: desired.pricingRules as unknown as Prisma.InputJsonValue,
        inputPerMillion: desired.inputPerMillion,
        outputPerMillion: desired.outputPerMillion,
        cachedInputPerMillion: desired.cachedInputPerMillion,
        cacheWritePerMillion: desired.cacheWritePerMillion,
        reasoningPerMillion: desired.reasoningPerMillion,
        currency: desired.currency,
        effectiveFrom: now,
        effectiveTo: null,
        sourceKey: desired.sourceKey,
        createdAt: now,
      })
      opened += 1
      continue
    }

    const effectiveFrom = everExisted.has(triple) ? now : 0n
    rowsToInsert.push({
      id: generateId('aiModelRoutePricing'),
      modelKey: desired.modelKey,
      routeKey: desired.routeKey,
      providerKey: desired.providerKey,
      serviceTier: desired.serviceTier,
      pricingRules: desired.pricingRules as unknown as Prisma.InputJsonValue,
      inputPerMillion: desired.inputPerMillion,
      outputPerMillion: desired.outputPerMillion,
      cachedInputPerMillion: desired.cachedInputPerMillion,
      cacheWritePerMillion: desired.cacheWritePerMillion,
      reasoningPerMillion: desired.reasoningPerMillion,
      currency: desired.currency,
      effectiveFrom,
      effectiveTo: null,
      sourceKey: desired.sourceKey,
      createdAt: now,
    })
    opened += 1
  }

  for (const [triple, existing] of openByTriple) {
    if (!desiredByTriple.has(triple)) {
      idsToClose.push(existing.id)
      closed += 1
    }
  }

  if (apply) {
    for (const providerKey of [...directProvidersToEnsure].sort()) {
      await repository.ensureDirectRoute(providerKey, {
        providerName: providerNames.get(providerKey),
        now,
      })
    }
    if (ensureOpenRouterRoute) {
      await repository.ensureGatewayRoute('openrouter', {
        name: 'OpenRouter',
        gatewayProviderKey: 'openrouter',
        now,
        sourceKey: OPENROUTER_PRICING_SOURCE,
      })
    }
    // Close superseded/disappeared open rows before inserting replacements so the
    // partial unique index (effective_to IS NULL) is never violated.
    await repository.closeModelRoutePricingRows(idsToClose, now)
    await repository.createModelRoutePricingMany(rowsToInsert)
  }

  return { opened, closed, unchanged, skippedNoPrice }
}
