import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../../db/generated/prisma/client.js'

const { repository } = vi.hoisted(() => ({
  repository: {
    findProviderModelsBySources: vi.fn(),
    findOpenModelRoutePricingBySources: vi.fn(),
    findHistoricalModelRoutePricingTriples: vi.fn(),
    findAllProviders: vi.fn(),
    ensureDirectRoute: vi.fn(),
    ensureGatewayRoute: vi.fn(),
    closeModelRoutePricingRows: vi.fn(),
    createModelRoutePricingMany: vi.fn(),
  },
}))

vi.mock('../ai-catalog.repository.js', () => repository)

import {
  extractModelsDevPricing,
  extractOpenRouterPricing,
  pricingRulesEqual,
  syncListPrices,
} from './pricing.js'

const NOW = 1_796_500_000n

function modelsDevOffering(overrides: Record<string, unknown> = {}) {
  return {
    providerKey: 'anthropic',
    modelKey: 'claude-sonnet-5-5',
    rawModelIdentifier: 'claude-sonnet-5-5',
    status: 'active',
    sourceKey: 'models-dev',
    metadata: {
      cost: {
        input: 2,
        output: 10,
        cache_read: 0.1,
        cache_write: 2.5,
      },
      fastCost: null,
    },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  repository.findProviderModelsBySources.mockResolvedValue([])
  repository.findOpenModelRoutePricingBySources.mockResolvedValue([])
  repository.findHistoricalModelRoutePricingTriples.mockResolvedValue([])
  repository.findAllProviders.mockResolvedValue([
    { key: 'anthropic', name: 'Anthropic' },
    { key: 'openai', name: 'OpenAI' },
    { key: 'openrouter', name: 'OpenRouter' },
  ])
  repository.ensureDirectRoute.mockResolvedValue({
    id: 'airte_1',
    key: 'direct:anthropic',
  })
  repository.ensureGatewayRoute.mockResolvedValue({
    id: 'airte_or',
    key: 'openrouter',
  })
  repository.closeModelRoutePricingRows.mockResolvedValue(undefined)
  repository.createModelRoutePricingMany.mockResolvedValue(undefined)
})

describe('syncListPrices', () => {
  it('inserts first import with effectiveFrom = 0 and ensures direct route', async () => {
    repository.findProviderModelsBySources.mockResolvedValue([
      modelsDevOffering({
        metadata: {
          cost: {
            input: 2,
            output: 10,
            cache_read: 0.1,
            cache_write: 2.5,
            context_over_200k: { input: 4, output: 15 },
            tiers: [
              {
                tier: { type: 'context', size: 500_000 },
                input: 8,
                output: 20,
                cache_read: 0.4,
              },
              {
                tier: { type: 'context', size: 200_000 },
                input: 4,
                output: 15,
                cache_read: 0.2,
              },
            ],
          },
          fastCost: {
            input: 4,
            output: 20,
            cache_read: 0.2,
          },
        },
      }),
    ])

    const result = await syncListPrices({ apply: true, now: NOW })

    expect(result).toEqual({
      opened: 2,
      closed: 0,
      unchanged: 0,
      skippedNoPrice: 0,
    })
    expect(repository.ensureDirectRoute).toHaveBeenCalledWith('anthropic', {
      providerName: 'Anthropic',
      now: NOW,
    })
    expect(repository.closeModelRoutePricingRows).toHaveBeenCalledWith([], NOW)
    const inserted = repository.createModelRoutePricingMany.mock
      .calls[0]![0] as Array<Record<string, unknown>>
    expect(inserted).toHaveLength(2)

    const standard = inserted.find((r) => r['serviceTier'] === null)!
    expect(standard['modelKey']).toBe('claude-sonnet-5-5')
    expect(standard['routeKey']).toBe('direct:anthropic')
    expect(standard['providerKey']).toBe('anthropic')
    expect(standard['effectiveFrom']).toBe(0n)
    expect(standard['effectiveTo']).toBeNull()
    expect(standard['currency']).toBe('USD')
    expect(standard['sourceKey']).toBe('models-dev')
    expect(
      (standard['inputPerMillion'] as Prisma.Decimal).eq(new Prisma.Decimal(2))
    ).toBe(true)
    expect(
      (standard['outputPerMillion'] as Prisma.Decimal).eq(
        new Prisma.Decimal(10)
      )
    ).toBe(true)
    expect(
      (standard['cachedInputPerMillion'] as Prisma.Decimal).eq(
        new Prisma.Decimal('0.1')
      )
    ).toBe(true)
    expect(
      (standard['cacheWritePerMillion'] as Prisma.Decimal).eq(
        new Prisma.Decimal('2.5')
      )
    ).toBe(true)
    // Tiers sorted by `above` and deduplicated at 200_000
    expect(standard['pricingRules']).toEqual([
      {
        type: 'context',
        above: 200_000,
        input: '4',
        output: '15',
        cacheRead: '0.2',
      },
      {
        type: 'context',
        above: 500_000,
        input: '8',
        output: '20',
        cacheRead: '0.4',
      },
    ])

    const fast = inserted.find((r) => r['serviceTier'] === 'fast')!
    expect(fast['effectiveFrom']).toBe(0n)
    expect(
      (fast['inputPerMillion'] as Prisma.Decimal).eq(new Prisma.Decimal(4))
    ).toBe(true)
  })

  it('writes nothing when open row rates and rules match by decimal equality', async () => {
    repository.findProviderModelsBySources.mockResolvedValue([
      modelsDevOffering({
        metadata: {
          cost: {
            input: 2,
            output: 10,
            cache_read: 0.1,
            cache_write: 2.5,
            context_over_200k: { input: 4, output: 15 },
          },
          fastCost: null,
        },
      }),
    ])
    repository.findOpenModelRoutePricingBySources.mockResolvedValue([
      {
        id: 'aimrp_existing',
        modelKey: 'claude-sonnet-5-5',
        routeKey: 'direct:anthropic',
        providerKey: 'anthropic',
        serviceTier: null,
        // Different string scale ("2.00000000" vs "2", "0.10" vs "0.1") — equal as Decimal
        inputPerMillion: new Prisma.Decimal('2.00000000'),
        outputPerMillion: new Prisma.Decimal('10.00'),
        cachedInputPerMillion: new Prisma.Decimal('0.1000'),
        cacheWritePerMillion: new Prisma.Decimal('2.50'),
        reasoningPerMillion: null,
        pricingRules: [
          { type: 'context', above: 200_000, input: '4.00', output: '15.0' },
        ],
        currency: 'USD',
        effectiveFrom: 0n,
        effectiveTo: null,
        sourceKey: 'models-dev',
      },
    ])

    const result = await syncListPrices({ apply: true, now: NOW })

    expect(result).toEqual({
      opened: 0,
      closed: 0,
      unchanged: 1,
      skippedNoPrice: 0,
    })
    expect(repository.closeModelRoutePricingRows).toHaveBeenCalledWith([], NOW)
    expect(repository.createModelRoutePricingMany).toHaveBeenCalledWith([])
  })

  it('closes open row at now and opens replacement at now when a rate changes', async () => {
    const order: string[] = []
    repository.closeModelRoutePricingRows.mockImplementation(async () => {
      order.push('close')
    })
    repository.createModelRoutePricingMany.mockImplementation(async () => {
      order.push('create')
    })

    repository.findProviderModelsBySources.mockResolvedValue([
      modelsDevOffering({
        metadata: {
          cost: { input: 3, output: 15, cache_read: 0.3, cache_write: 3.75 },
          fastCost: null,
        },
      }),
    ])
    repository.findOpenModelRoutePricingBySources.mockResolvedValue([
      {
        id: 'aimrp_old',
        modelKey: 'claude-sonnet-5-5',
        routeKey: 'direct:anthropic',
        providerKey: 'anthropic',
        serviceTier: null,
        inputPerMillion: new Prisma.Decimal(2),
        outputPerMillion: new Prisma.Decimal(10),
        cachedInputPerMillion: new Prisma.Decimal('0.1'),
        cacheWritePerMillion: new Prisma.Decimal('2.5'),
        reasoningPerMillion: null,
        pricingRules: [],
        currency: 'USD',
        effectiveFrom: 0n,
        effectiveTo: null,
        sourceKey: 'models-dev',
      },
    ])

    const result = await syncListPrices({ apply: true, now: NOW })

    expect(result).toEqual({
      opened: 1,
      closed: 1,
      unchanged: 0,
      skippedNoPrice: 0,
    })
    // Close MUST happen before insert to satisfy the partial unique index
    expect(order).toEqual(['close', 'create'])
    expect(repository.closeModelRoutePricingRows).toHaveBeenCalledWith(
      ['aimrp_old'],
      NOW
    )
    const inserted = repository.createModelRoutePricingMany.mock
      .calls[0]![0] as Array<Record<string, unknown>>
    expect(inserted).toHaveLength(1)
    expect(inserted[0]!['effectiveFrom']).toBe(NOW)
    expect(inserted[0]!['effectiveTo']).toBeNull()
    expect(
      (inserted[0]!['inputPerMillion'] as Prisma.Decimal).eq(
        new Prisma.Decimal(3)
      )
    ).toBe(true)
  })

  it('closes an open row when its offering disappears', async () => {
    repository.findProviderModelsBySources.mockResolvedValue([])
    repository.findOpenModelRoutePricingBySources.mockResolvedValue([
      {
        id: 'aimrp_gone',
        modelKey: 'retired-model',
        routeKey: 'direct:anthropic',
        providerKey: 'anthropic',
        serviceTier: null,
        inputPerMillion: new Prisma.Decimal(1),
        outputPerMillion: new Prisma.Decimal(5),
        cachedInputPerMillion: null,
        cacheWritePerMillion: null,
        reasoningPerMillion: null,
        pricingRules: [],
        currency: 'USD',
        effectiveFrom: 0n,
        effectiveTo: null,
        sourceKey: 'models-dev',
      },
    ])

    const result = await syncListPrices({ apply: true, now: NOW })

    expect(result).toEqual({
      opened: 0,
      closed: 1,
      unchanged: 0,
      skippedNoPrice: 0,
    })
    expect(repository.closeModelRoutePricingRows).toHaveBeenCalledWith(
      ['aimrp_gone'],
      NOW
    )
    expect(repository.createModelRoutePricingMany).toHaveBeenCalledWith([])
  })

  it('converts OpenRouter per-token decimal strings to per-million on route openrouter and skips -1', async () => {
    repository.findProviderModelsBySources.mockResolvedValue([
      {
        providerKey: 'openrouter',
        modelKey: 'claude-sonnet-5-5',
        rawModelIdentifier: 'anthropic/claude-sonnet-5-5',
        status: 'active',
        sourceKey: 'openrouter',
        metadata: {
          pricing: {
            prompt: '0.000002',
            completion: '0.000010',
            input_cache_read: '0.0000001',
            input_cache_write: '0.0000025',
          },
        },
      },
      {
        providerKey: 'openrouter',
        modelKey: 'variable-model',
        rawModelIdentifier: 'openrouter/auto',
        status: 'active',
        sourceKey: 'openrouter',
        metadata: {
          pricing: {
            prompt: '-1',
            completion: '0.00001',
          },
        },
      },
    ])

    const result = await syncListPrices({ apply: true, now: NOW })

    expect(result).toEqual({
      opened: 1,
      closed: 0,
      unchanged: 0,
      skippedNoPrice: 1,
    })
    expect(repository.ensureDirectRoute).not.toHaveBeenCalled()
    expect(repository.ensureGatewayRoute).toHaveBeenCalledWith(
      'openrouter',
      expect.objectContaining({ gatewayProviderKey: 'openrouter' })
    )
    const inserted = repository.createModelRoutePricingMany.mock
      .calls[0]![0] as Array<Record<string, unknown>>
    expect(inserted).toHaveLength(1)
    expect(inserted[0]!['routeKey']).toBe('openrouter')
    expect(inserted[0]!['sourceKey']).toBe('openrouter')
    expect(
      (inserted[0]!['inputPerMillion'] as Prisma.Decimal).eq(
        new Prisma.Decimal('2')
      )
    ).toBe(true)
    expect(
      (inserted[0]!['outputPerMillion'] as Prisma.Decimal).eq(
        new Prisma.Decimal('10')
      )
    ).toBe(true)
    expect(
      (inserted[0]!['cachedInputPerMillion'] as Prisma.Decimal).eq(
        new Prisma.Decimal('0.1')
      )
    ).toBe(true)
    expect(
      (inserted[0]!['cacheWritePerMillion'] as Prisma.Decimal).eq(
        new Prisma.Decimal('2.5')
      )
    ).toBe(true)
  })

  it('does not write when apply is false', async () => {
    repository.findProviderModelsBySources.mockResolvedValue([
      modelsDevOffering(),
    ])
    const result = await syncListPrices({ apply: false, now: NOW })
    expect(result.opened).toBe(1)
    expect(repository.ensureDirectRoute).not.toHaveBeenCalled()
    expect(repository.closeModelRoutePricingRows).not.toHaveBeenCalled()
    expect(repository.createModelRoutePricingMany).not.toHaveBeenCalled()
  })

  it('extracts OpenRouter and models.dev pricing helpers cleanly', () => {
    expect(
      extractOpenRouterPricing({
        providerKey: 'openrouter',
        modelKey: 'm1',
        rawModelIdentifier: 'a/m1',
        status: 'active',
        sourceKey: 'openrouter',
        metadata: { pricing: { prompt: '0.0000015', completion: '-1' } },
      })
    ).toEqual([])
    expect(
      extractModelsDevPricing(modelsDevOffering({ metadata: { cost: null } }))
    ).toEqual([])
    expect(
      pricingRulesEqual(
        [{ type: 'context', above: 200_000, input: '6.0', output: '22.50' }],
        [{ type: 'context', above: 200_000, input: 6, output: 22.5 }]
      )
    ).toBe(true)
  })
})
