import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SeedPlan } from '@876/projects/ai-catalog/seed'
import {
  catalogState,
  resetCatalogState,
} from '../../delivery/__tests__/plan-catalog-fake.js'

const { repository } = vi.hoisted(() => ({
  repository: {
    withCatalogTransaction: vi.fn(async (work: () => Promise<void>) => work()),
    listReconciliationCandidates: vi.fn(async () => []),
    findOrganization: vi.fn(),
    findCatalogSource: vi.fn(),
    upsertOrganizationByKey: vi.fn(),
    findProvider: vi.fn(),
    upsertProviderByKey: vi.fn(),
    findModelRow: vi.fn(),
    upsertModelByKey: vi.fn(),
    upsertModelFamilyByKey: vi.fn(),
    findHarness: vi.fn(),
    upsertHarnessByKey: vi.fn(),
    findRoute: vi.fn(),
    upsertRouteByKey: vi.fn(),
    upsertHarnessRouteLink: vi.fn(),
    upsertHarnessModelBinding: vi.fn(),
    upsertProviderModelBinding: vi.fn(),
    upsertModelAliasRecord: vi.fn(),
    upsertExternalRef: vi.fn(),
    upsertModelOrganizationLink: vi.fn(),
    ensureCatalogSource: vi.fn(),
    createSyncRun: vi.fn(),
    finishSyncRun: vi.fn(),
  },
}))

vi.mock('../ai-catalog.repository.js', () => repository)
vi.mock('../../../db/index.js', async () => {
  const fake = await import('../../delivery/__tests__/plan-catalog-fake.js')
  return { prisma: fake.catalogPrisma }
})

import { applySeedPlans, syncBootstrapAiCatalog } from '../ai-catalog.seed.js'

const NOW = 1790000000n

beforeEach(() => {
  vi.clearAllMocks()
  resetCatalogState()
  repository.findOrganization.mockResolvedValue(null)
  repository.findProvider.mockResolvedValue(null)
  repository.findModelRow.mockResolvedValue(null)
  repository.findHarness.mockResolvedValue(null)
  repository.findRoute.mockResolvedValue(null)
  repository.findCatalogSource.mockResolvedValue(null)
  repository.upsertModelAliasRecord.mockImplementation(
    async (data: { id: string }) => data
  )
})

describe('syncBootstrapAiCatalog', () => {
  it('returns an application failure when a catalogue mutation fails', async () => {
    repository.upsertOrganizationByKey.mockRejectedValueOnce(
      new Error('write failed')
    )
    const result = await syncBootstrapAiCatalog({ apply: true })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/ai-catalog-seed-failed')
    expect(repository.finishSyncRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'failed', failures: 1 })
    )
  })
  it('dry-runs counts without writing', async () => {
    const result = await syncBootstrapAiCatalog({ apply: false })
    expect(result.error).toBeNull()
    expect(result.data?.modelsCreated).toBeGreaterThanOrEqual(90)
    expect(result.data?.harnessesCreated).toBeGreaterThanOrEqual(35)
    expect(repository.upsertModelByKey).not.toHaveBeenCalled()
    expect(repository.createSyncRun).not.toHaveBeenCalled()
  })

  it('creates rows and records a sync run on apply', async () => {
    const result = await syncBootstrapAiCatalog({ apply: true })
    expect(result.error).toBeNull()
    expect(
      repository.upsertModelByKey.mock.calls.length
    ).toBeGreaterThanOrEqual(90)
    expect(
      repository.upsertHarnessModelBinding.mock.calls.length
    ).toBeGreaterThan(0)
    expect(repository.upsertModelAliasRecord.mock.calls.length).toBeGreaterThan(
      0
    )
    expect(repository.createSyncRun).toHaveBeenCalledOnce()
    expect(repository.finishSyncRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'completed' })
    )
  })

  it('never reassigns a model claimed by another provider', async () => {
    repository.findModelRow.mockImplementation(async (key: string) => {
      if (key === 'gpt-6-sol')
        return {
          id: 'aimod_1',
          key,
          providerKey: 'someone-else',
          sourceKey: 'seed',
          createdAt: NOW,
        }
      return null
    })
    const result = await syncBootstrapAiCatalog({ apply: true })
    expect(result.error).toBeNull()
    expect(result.data?.conflicts).toBeGreaterThanOrEqual(1)
    const writtenKeys = repository.upsertModelByKey.mock.calls.map(
      (call) => (call[0] as { key: string }).key
    )
    expect(writtenKeys).not.toContain('gpt-6-sol')
  })

  it('fill-misses but never overwrites discovery-owned rows', async () => {
    repository.findModelRow.mockImplementation(async (key: string) => {
      if (key === 'gpt-6-sol')
        return {
          id: 'aimod_1',
          key,
          providerKey: 'openai',
          sourceKey: 'anthropic',
          familyKey: null,
          developerOrgKey: null,
          capabilities: null,
          contextWindow: null,
          maxOutputTokens: null,
          documentationUrl: null,
          createdAt: NOW,
        }
      return null
    })
    const result = await syncBootstrapAiCatalog({ apply: true })
    expect(result.error).toBeNull()
    const writtenKeys = repository.upsertModelByKey.mock.calls.map(
      (call) => (call[0] as { key: string }).key
    )
    expect(writtenKeys).toContain('gpt-6-sol')
    expect(repository.upsertModelByKey).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'gpt-6-sol',
        familyKey: 'gpt-6',
        sourceKey: 'anthropic',
      })
    )
  })
})

function sampleSeedPlan(overrides: Partial<SeedPlan> = {}): SeedPlan {
  return {
    providerKey: 'anthropic',
    modelDeveloperKey: 'anthropic',
    key: 'claude-pro',
    name: 'Claude Pro',
    aliases: ['Pro'],
    families: [
      { familyKey: 'claude-opus', notes: 'Included' },
      { familyKey: 'claude-sonnet', notes: null },
    ],
    kind: 'consumer',
    status: 'active',
    prices: [
      {
        amount: '20',
        currency: 'USD',
        period: 'month',
        billing: 'monthly',
        basis: 'plan',
        label: 'Monthly',
      },
    ],
    buckets: [],
    trainsOnInputsByDefault: null,
    optOutAvailable: null,
    zeroRetentionAvailable: null,
    supersedesPlanId: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceUrl: 'https://claude.com/pricing',
    checkedAt: '2026-12-06',
    notes: null,
    ...overrides,
  }
}

describe('applySeedPlans', () => {
  it('creates, updates, replaces families/aliases, and retires removed shared plans without deleting them', async () => {
    const planA = sampleSeedPlan()
    const planB = sampleSeedPlan({
      providerKey: 'openai',
      modelDeveloperKey: 'openai',
      key: 'chatgpt-plus',
      name: 'ChatGPT Plus',
      aliases: ['Plus'],
      families: [{ familyKey: 'gpt-sol', notes: null }],
    })

    const created = await applySeedPlans({ plans: [planA, planB], now: NOW })
    expect(created).toEqual({
      plansCreated: 2,
      plansUpdated: 0,
      tenantPlansMerged: 0,
      subscriptionsRepointed: 0,
    })
    expect(catalogState.plans).toHaveLength(2)
    expect(catalogState.plans.every((p) => p.tenantId === null)).toBe(true)

    const again = await applySeedPlans({ plans: [planA, planB], now: NOW })
    expect(again).toEqual({
      plansCreated: 0,
      plansUpdated: 0,
      tenantPlansMerged: 0,
      subscriptionsRepointed: 0,
    })

    const updatedPlanA = sampleSeedPlan({
      name: 'Claude Pro Updated',
      aliases: ['Claude Personal'],
      families: [{ familyKey: 'claude-haiku', notes: 'Fast tier' }],
    })
    const updated = await applySeedPlans({
      plans: [updatedPlanA],
      now: NOW + 100n,
    })
    expect(updated).toEqual({
      plansCreated: 0,
      plansUpdated: 2,
      tenantPlansMerged: 0,
      subscriptionsRepointed: 0,
    })

    const storedA = catalogState.plans.find((p) => p.key === 'claude-pro')!
    expect(storedA.name).toBe('Claude Pro Updated')
    expect(
      catalogState.families
        .filter((f) => f.planId === storedA.id)
        .map((f) => ({ familyKey: f.familyKey, notes: f.notes }))
    ).toEqual([{ familyKey: 'claude-haiku', notes: 'Fast tier' }])
    expect(
      catalogState.aliases
        .filter((a) => a.planId === storedA.id)
        .map((a) => a.alias)
    ).toEqual(['Claude Personal'])

    const storedB = catalogState.plans.find((p) => p.key === 'chatgpt-plus')!
    expect(storedB.status).toBe('retired')
    expect(storedB.effectiveTo).toBe(NOW + 100n)
  })

  it('merges matching tenant plans by repointing subscriptions and moving aliases before deleting', async () => {
    catalogState.plans.push({
      id: 'aiplan_tenant_1',
      tenantId: 'tnt_1',
      providerKey: 'anthropic',
      modelDeveloperKey: 'anthropic',
      key: 'claude-pro',
      name: 'Tenant Claude Pro',
      kind: 'consumer',
      status: 'active',
      prices: [],
      buckets: [],
      trainsOnInputsByDefault: null,
      optOutAvailable: null,
      zeroRetentionAvailable: null,
      supersedesPlanId: null,
      effectiveFrom: null,
      effectiveTo: null,
      sourceUrl: null,
      checkedAt: null,
      notes: null,
      createdAt: NOW,
      updatedAt: NOW,
    })
    catalogState.aliases.push(
      {
        id: 'aiplal_dup',
        tenantId: 'tnt_1',
        planId: 'aiplan_tenant_1',
        alias: 'Pro',
        aliasKey: 'pro',
        createdAt: NOW,
      },
      {
        id: 'aiplal_custom',
        tenantId: 'tnt_1',
        planId: 'aiplan_tenant_1',
        alias: 'Legacy Claude Pro',
        aliasKey: 'legacy claude pro',
        createdAt: NOW,
      }
    )
    catalogState.subscriptions.push({
      id: 'asub_1',
      tenantId: 'tnt_1',
      accountId: 'acct_1',
      planId: 'aiplan_tenant_1',
      priceAmount: { toFixed: () => '20' },
      currency: 'USD',
      period: 'month',
      startedAt: NOW,
      renewsAt: null,
      renew: true,
      cancelledAt: null,
      notes: null,
      revision: 1,
      createdAt: NOW,
      updatedAt: NOW,
    })

    const result = await applySeedPlans({
      plans: [sampleSeedPlan()],
      now: NOW + 10n,
    })
    expect(result).toEqual({
      plansCreated: 1,
      plansUpdated: 0,
      tenantPlansMerged: 1,
      subscriptionsRepointed: 1,
    })

    expect(catalogState.plans).toHaveLength(1)
    const shared = catalogState.plans[0]!
    expect(shared.tenantId).toBeNull()
    expect(catalogState.subscriptions[0]!.planId).toBe(shared.id)
    expect(
      catalogState.aliases
        .filter((a) => a.planId === shared.id)
        .map((a) => ({ alias: a.alias, tenantId: a.tenantId }))
        .sort((a, b) => a.alias.localeCompare(b.alias))
    ).toEqual([
      { alias: 'Legacy Claude Pro', tenantId: null },
      { alias: 'Pro', tenantId: null },
    ])
  })
})
