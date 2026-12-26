import { Prisma } from '../../../db/generated/prisma/client.js'
import { fetchGuardedJson } from './catalog-fetch.js'

/**
 * The LiteLLM price file (MIT licence). It is read for the two rates that
 * models.dev does not have, and never adds a model or changes another rate.
 */
export const LITELLM_PRICES_URL =
  'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json'
export const LITELLM_FETCH_TIMEOUT_MS = 30_000
export const LITELLM_MAX_BYTES = 32 * 1024 * 1024

const MILLION = new Prisma.Decimal(1_000_000)
const TIER_KEY =
  /^cache_creation_input_token_cost_above_1hr_above_(\d+)k_tokens$/

/** Provider names that differ from the catalog's. */
const PROVIDERS: Readonly<Record<string, string>> = { gemini: 'google' }

/** The rates of one model in the file; tokens per million, searches per request. */
export type LiteLlmPrice = {
  input: Prisma.Decimal
  cacheWrite1h: Prisma.Decimal | null
  /** The one-hour write above a number of input tokens. */
  cacheWrite1hAbove: ReadonlyMap<number, Prisma.Decimal>
  webSearch: Prisma.Decimal | null
}

export type LiteLlmPrices = ReadonlyMap<string, LiteLlmPrice>

export function liteLlmPriceKey(providerKey: string, modelId: string): string {
  return `${providerKey}\0${modelId}`
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readRate(value: unknown): Prisma.Decimal | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? new Prisma.Decimal(value)
    : null
}

function perMillion(value: unknown): Prisma.Decimal | null {
  return readRate(value)?.mul(MILLION) ?? null
}

export function parseLiteLlmPrices(body: unknown): LiteLlmPrices {
  if (!isPlainRecord(body)) throw new Error('Invalid LiteLLM price file')
  const prices = new Map<string, LiteLlmPrice>()
  for (const [id, entry] of Object.entries(body)) {
    if (!isPlainRecord(entry)) continue
    const provider = entry['litellm_provider']
    const input = perMillion(entry['input_cost_per_token'])
    if (typeof provider !== 'string' || !input) continue
    const tiers = new Map<number, Prisma.Decimal>()
    for (const [key, value] of Object.entries(entry)) {
      const above = TIER_KEY.exec(key)?.[1]
      const rate = above ? perMillion(value) : null
      if (rate) tiers.set(Number(above) * 1000, rate)
    }
    const search = entry['search_context_cost_per_query']
    const modelId = id.startsWith(`${provider}/`)
      ? id.slice(provider.length + 1)
      : id
    const key = liteLlmPriceKey(PROVIDERS[provider] ?? provider, modelId)
    if (prices.has(key)) continue
    prices.set(key, {
      input,
      cacheWrite1h: perMillion(
        entry['cache_creation_input_token_cost_above_1hr']
      ),
      cacheWrite1hAbove: tiers,
      webSearch: isPlainRecord(search)
        ? readRate(search['search_context_size_medium'])
        : null,
    })
  }
  if (prices.size === 0) throw new Error('Empty LiteLLM price file')
  return prices
}

export type LiteLlmFetchResult =
  | { status: 'not-modified' }
  | {
      status: 'ok'
      etag: string | null
      contentHash: string
      prices: LiteLlmPrices
    }

export async function fetchLiteLlmPrices(
  options: { etag?: string | null; fetcher?: typeof fetch } = {}
): Promise<LiteLlmFetchResult> {
  const result = await fetchGuardedJson({
    url: LITELLM_PRICES_URL,
    timeoutMs: LITELLM_FETCH_TIMEOUT_MS,
    maxBytes: LITELLM_MAX_BYTES,
    etag: options.etag,
    fetcher: options.fetcher,
  })
  if (result.status === 'not-modified') return result
  return {
    status: 'ok',
    etag: result.etag,
    contentHash: result.contentHash,
    prices: parseLiteLlmPrices(result.body),
  }
}
