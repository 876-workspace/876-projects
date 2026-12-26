import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../../db/generated/prisma/client.js'

const { repository } = vi.hoisted(() => ({
  repository: {
    ensureCatalogSource: vi.fn(),
    findOpenModelRoutePricingBySources: vi.fn(),
    findModelRoutePricingBySources: vi.fn(),
    findProviderModelsBySources: vi.fn(),
    updateModelRoutePricingRates: vi.fn(),
    closeModelRoutePricingRows: vi.fn(),
    createModelRoutePricingMany: vi.fn(),
    updateCatalogSourceSyncState: vi.fn(),
    withCatalogTransaction: vi.fn((work: () => unknown) => work()),
  },
}))
vi.mock('../ai-catalog.repository.js', () => repository)

import { LITELLM_PRICES } from './__fixtures__/litellm.fixture.js'
import { planExtraRates, syncExtraRates } from './extra-rates.js'
import { parseLiteLlmPrices } from './litellm.js'

const NOW = 1_797_000_000n
type Row = Parameters<typeof planExtraRates>[0]['rows'][number]
const decimal = (value: number) => new Prisma.Decimal(value)
const prices = parseLiteLlmPrices(LITELLM_PRICES)

function row(overrides: Partial<Row> = {}): Row {
  return {
    id: 'aimrp_1',
    modelKey: 'claude-opus-5-5',
    routeKey: 'direct:anthropic',
    providerKey: 'anthropic',
    serviceTier: null,
    pricingRules: [],
    reasoningPerMillion: null,
    inputPerMillion: decimal(4),
    outputPerMillion: decimal(20),
    cachedInputPerMillion: decimal(0.2),
    cacheWritePerMillion: decimal(5),
    cacheWrite1hPerMillion: null,
    webSearchPerRequest: null,
    derivedRates: [],
    currency: 'USD',
    effectiveFrom: 0n,
    effectiveTo: null,
    sourceKey: 'models-dev',
    createdAt: 0n,
    ...overrides,
  }
}

const plan = (rows: Row[], file: typeof prices | null = prices) =>
  planExtraRates({ rows, offerings: [], prices: file, now: NOW })

describe('planExtraRates', () => {
  it('fills the rates per million and leaves the search price per request', () => {
    const { updates, replacements, mismatched } = plan([row()])
    expect(replacements).toEqual([])
    expect(mismatched).toEqual([])
    expect(updates).toHaveLength(1)
    expect(updates[0]!.rates.cacheWrite1hPerMillion?.toString()).toBe('8')
    expect(updates[0]!.rates.webSearchPerRequest?.toString()).toBe('0.01')
    expect(updates[0]!.rates.derivedRates).toEqual([])
  })

  it('changes nothing on the second refresh', () => {
    const open = row({
      pricingRules: [{ type: 'context', above: 200_000, input: '8' }],
    })
    const filled = plan([open]).updates[0]!.rates
    const again = plan([{ ...open, ...filled }])
    expect(again.updates).toEqual([])
    expect(again.replacements).toEqual([])
    expect(filled.pricingRules[0]!.cacheWrite1h).toBe('16')
  })

  it('leaves a model alone whose input price differs from the file', () => {
    const openai = row({
      modelKey: 'gpt-5.5',
      routeKey: 'direct:openai',
      providerKey: 'openai',
      inputPerMillion: decimal(4),
    })
    const result = plan([openai])
    expect(result.mismatched).toEqual(['gpt-5.5'])
    expect(result.updates).toEqual([])
  })

  it('calculates the one-hour write of Anthropic without the file', () => {
    const { rates } = plan([row()], null).updates[0]!
    expect(rates.cacheWrite1hPerMillion?.toString()).toBe('8')
    expect(rates.derivedRates).toEqual(['cacheWrite1h'])
    expect(rates.webSearchPerRequest).toBeNull()
  })

  it('fills earlier rows only from prices that belonged to them', () => {
    const samePrice = row({
      id: 'same',
      effectiveFrom: 100n,
      effectiveTo: 200n,
    })
    const otherPrice = row({
      id: 'other',
      inputPerMillion: decimal(5),
      effectiveTo: 100n,
    })
    const { updates } = plan([
      otherPrice,
      samePrice,
      row({ effectiveFrom: 200n }),
    ])
    const rates = Object.fromEntries(updates.map((u) => [u.id, u.rates]))
    expect(rates['same']!.webSearchPerRequest?.toString()).toBe('0.01')
    expect(rates['same']!.derivedRates).toEqual([])
    expect(rates['other']!.cacheWrite1hPerMillion?.toString()).toBe('10')
    expect(rates['other']!.derivedRates).toEqual(['cacheWrite1h'])
    expect(rates['other']!.webSearchPerRequest).toBeNull()
  })

  it('starts a new dated row when a known rate changes', () => {
    const open = row({
      cacheWrite1hPerMillion: decimal(6),
      webSearchPerRequest: decimal(0.01),
    })
    const closed = row({
      id: 'closed',
      cacheWrite1hPerMillion: decimal(6),
      webSearchPerRequest: decimal(0.01),
      effectiveTo: 50n,
    })
    const { updates, replacements } = plan([
      closed,
      { ...open, effectiveFrom: 50n },
    ])
    expect(updates).toEqual([])
    expect(replacements).toHaveLength(1)
    expect(replacements[0]!.rates.cacheWrite1hPerMillion?.toString()).toBe('8')
  })
})

describe('syncExtraRates', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    repository.ensureCatalogSource.mockResolvedValue({
      etag: '"1"',
      lastSuccessfulSyncAt: 10n,
    })
    repository.findProviderModelsBySources.mockResolvedValue([])
  })

  const respond = (status: number, body: unknown = null) =>
    vi.fn(
      async () =>
        new Response(body === null ? null : JSON.stringify(body), { status })
    ) as unknown as typeof fetch

  it('goes on without the file and does not record a read', async () => {
    repository.findOpenModelRoutePricingBySources.mockResolvedValue([row()])
    repository.findModelRoutePricingBySources.mockResolvedValue([row()])
    const summary = await syncExtraRates({ now: NOW, fetcher: respond(500) })
    expect(summary).toMatchObject({ file: 'failed', updated: 1 })
    expect(repository.updateCatalogSourceSyncState).not.toHaveBeenCalled()
  })

  it('asks for the whole file when a price row is newer than the last read', async () => {
    const newer = row({ createdAt: 11n })
    repository.findOpenModelRoutePricingBySources.mockResolvedValue([newer])
    repository.findModelRoutePricingBySources.mockResolvedValue([newer])
    const fetcher = respond(200, LITELLM_PRICES)
    const summary = await syncExtraRates({ now: NOW, fetcher })
    expect(summary).toMatchObject({ file: 'read', updated: 1 })
    const { headers } = vi.mocked(fetcher).mock.calls[0]![1]!
    expect(headers).not.toHaveProperty('If-None-Match')
  })
})
