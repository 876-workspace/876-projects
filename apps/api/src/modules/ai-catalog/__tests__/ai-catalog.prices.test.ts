import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../../db/generated/prisma/client.js'

const { deliveryMod, repository } = vi.hoisted(() => ({
  deliveryMod: { resolveEnabledTenant: vi.fn() },
  repository: {
    findModel: vi.fn(),
    listOpenModelRoutePricing: vi.fn(),
    listOpenModelRoutePricingMany: vi.fn(),
  },
}))

vi.mock('../../delivery/index.js', () => deliveryMod)
vi.mock('../ai-catalog.repository.js', () => repository)

import { listModelPrices, listModelPricesBatch } from '../ai-catalog.service.js'

const NOW = 1788400000n

function makeModel(overrides: Record<string, unknown> = {}) {
  return {
    id: 'aimod_claude-sonnet-5-5',
    key: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    providerKey: 'anthropic',
    iconKey: 'organizations/anthropic',
    aliases: [],
    familyKey: 'claude-sonnet',
    familyRecord: { name: 'Claude Sonnet' },
    developerOrgKey: 'anthropic',
    developerOrg: { name: 'Anthropic' },
    lifecycle: 'active',
    recordClass: 'canonical',
    verificationStatus: 'verified',
    capabilities: { toolCall: true, reasoning: true },
    contextWindow: 200000,
    maxOutputTokens: 64000,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

function makePriceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'aiprc_1',
    modelKey: 'claude-sonnet-5-5',
    routeKey: 'direct:anthropic',
    providerKey: 'anthropic',
    serviceTier: null,
    pricingRules: [],
    inputPerMillion: new Prisma.Decimal('3.00'),
    outputPerMillion: new Prisma.Decimal('15.00'),
    cachedInputPerMillion: new Prisma.Decimal('0.30'),
    cacheWritePerMillion: new Prisma.Decimal('3.75'),
    reasoningPerMillion: null,
    currency: 'USD',
    effectiveFrom: 1780000000n,
    effectiveTo: null,
    sourceKey: 'models-dev',
    route: { key: 'direct:anthropic', name: 'Anthropic API' },
    provider: { key: 'anthropic', name: 'Anthropic' },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  deliveryMod.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tnt_1' },
    error: null,
  })
  repository.findModel.mockResolvedValue(makeModel())
  repository.listOpenModelRoutePricing.mockResolvedValue([])
})

describe('listModelPrices', () => {
  it('orders the developer direct route first (standard before fast), then remaining routes by exact decimal input price', async () => {
    repository.listOpenModelRoutePricing.mockResolvedValue([
      makePriceRow({
        id: 'aiprc_openrouter',
        routeKey: 'openrouter',
        providerKey: 'openrouter',
        inputPerMillion: new Prisma.Decimal('10.00'),
        outputPerMillion: new Prisma.Decimal('30.00'),
        route: { key: 'openrouter', name: 'OpenRouter' },
        provider: { key: 'openrouter', name: 'OpenRouter' },
      }),
      makePriceRow({
        id: 'aiprc_bedrock',
        routeKey: 'direct:amazon-bedrock',
        providerKey: 'amazon-bedrock',
        inputPerMillion: new Prisma.Decimal('2.50000001'),
        outputPerMillion: new Prisma.Decimal('12.50'),
        route: { key: 'direct:amazon-bedrock', name: 'Amazon Bedrock API' },
        provider: { key: 'amazon-bedrock', name: 'Amazon Bedrock' },
      }),
      makePriceRow({
        id: 'aiprc_vertex',
        routeKey: 'direct:google-vertex',
        providerKey: 'google-vertex',
        inputPerMillion: new Prisma.Decimal('2.50'),
        outputPerMillion: new Prisma.Decimal('12.50'),
        route: { key: 'direct:google-vertex', name: 'Google Vertex API' },
        provider: { key: 'google-vertex', name: 'Google Vertex' },
      }),
      makePriceRow({
        id: 'aiprc_anthropic_fast',
        routeKey: 'direct:anthropic',
        providerKey: 'anthropic',
        serviceTier: 'fast',
        inputPerMillion: new Prisma.Decimal('6.00'),
        outputPerMillion: new Prisma.Decimal('30.00'),
        route: { key: 'direct:anthropic', name: 'Anthropic API' },
        provider: { key: 'anthropic', name: 'Anthropic' },
      }),
      makePriceRow({
        id: 'aiprc_anthropic_std',
        routeKey: 'direct:anthropic',
        providerKey: 'anthropic',
        serviceTier: null,
        inputPerMillion: new Prisma.Decimal('3.00'),
        outputPerMillion: new Prisma.Decimal('15.00'),
        pricingRules: [
          { type: 'context', above: 200000, input: '6', output: '22.5' },
        ],
        route: { key: 'direct:anthropic', name: 'Anthropic API' },
        provider: { key: 'anthropic', name: 'Anthropic' },
      }),
    ])

    const result = await listModelPrices('org_1', 'claude-sonnet-5-5')
    expect(result.error).toBeNull()
    expect(
      result.data?.map((row) => ({
        routeKey: row.routeKey,
        serviceTier: row.serviceTier,
        inputPerMillion: row.inputPerMillion,
      }))
    ).toEqual([
      {
        routeKey: 'direct:anthropic',
        serviceTier: null,
        inputPerMillion: '3',
      },
      {
        routeKey: 'direct:anthropic',
        serviceTier: 'fast',
        inputPerMillion: '6',
      },
      {
        routeKey: 'direct:google-vertex',
        serviceTier: null,
        inputPerMillion: '2.5',
      },
      {
        routeKey: 'direct:amazon-bedrock',
        serviceTier: null,
        inputPerMillion: '2.50000001',
      },
      {
        routeKey: 'openrouter',
        serviceTier: null,
        inputPerMillion: '10',
      },
    ])
    // Rates stay exact decimal strings, never floats.
    expect(typeof result.data?.[0]?.inputPerMillion).toBe('string')
    expect(result.data?.[0]?.pricingRules).toEqual([
      { type: 'context', above: 200000, input: '6', output: '22.5' },
    ])
    expect(result.data?.[0]?.effectiveFrom).toBe(1780000000)
  })

  it('returns not-found when the model does not exist', async () => {
    repository.findModel.mockResolvedValue(null)
    const result = await listModelPrices('org_1', 'missing-model')
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/ai-catalog-entry-not-found')
  })
})

describe('listModelPricesBatch', () => {
  it('prices every known model with one pricing query and omits unknown keys', async () => {
    repository.findModel.mockImplementation(async (key: string) =>
      key === 'missing' ? null : makeModel({ key, providerKey: 'anthropic' })
    )
    repository.listOpenModelRoutePricingMany.mockResolvedValue([
      makePriceRow({ modelKey: 'a', inputPerMillion: '1' }),
      makePriceRow({ modelKey: 'b', inputPerMillion: '2' }),
    ])
    const result = await listModelPricesBatch('org_1', ['a', 'b', 'a', 'missing'])
    expect(repository.listOpenModelRoutePricingMany).toHaveBeenCalledTimes(1)
    expect(repository.listOpenModelRoutePricingMany).toHaveBeenCalledWith([
      'a',
      'b',
    ])
    expect(Object.keys(result.data ?? {})).toEqual(['a', 'b'])
    expect(result.data?.a).toHaveLength(1)
    expect(result.data?.b?.[0]?.inputPerMillion).toBe('2')
  })
})
