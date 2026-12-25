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

const { logError } = vi.hoisted(() => ({ logError: vi.fn() }))
vi.mock('../../../platform/logger.js', () => ({
  getLogger: () => ({ error: logError }),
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
    expect(logError).toHaveBeenCalledWith(
      {
        stage: 'catalogue transaction',
        runId: expect.any(String),
        failure: { type: 'Error', message: 'write failed' },
      },
      'ai_catalog_seed_failed'
    )
    expect(repository.finishSyncRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'failed', failures: 1 })
    )
  })
  it('reports a Prisma error code without logging database messages or metadata', async () => {
    const error = Object.assign(new Error('sensitive query values'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2002',
      meta: { value: 'do not persist' },
    })
    repository.upsertOrganizationByKey.mockRejectedValueOnce(error)
    await syncBootstrapAiCatalog({ apply: true })
    expect(logError).toHaveBeenCalledWith(
      {
        stage: 'catalogue transaction',
        runId: expect.any(String),
        failure: { type: error.name, code: 'P2002' },
      },
      'ai_catalog_seed_failed'
    )
  })

  it('redacts credentials before putting fallback messages in deployment logs', async () => {
    repository.upsertOrganizationByKey.mockRejectedValueOnce(
      new Error(
        'write failed using postgres://user:pass@db/project; authorization: Bearer hidden'
      )
    )
    await syncBootstrapAiCatalog({ apply: true })
    expect(logError).toHaveBeenCalledWith(
      expect.objectContaining({
        failure: {
          type: 'Error',
          message:
            'write failed using [redacted URL]; authorization [redacted]',
        },
      }),
      'ai_catalog_seed_failed'
    )
  })

  it('dry-runs counts without writing', async () => {
    const result = await syncBootstrapAiCatalog({ apply: false })
    expect(result.error).toBeNull()
    expect(result.data?.harnessesCreated).toBeGreaterThanOrEqual(35)
    expect(result.data?.organizationsCreated).toBeGreaterThanOrEqual(30)
    expect(result.data?.providersCreated).toBe(5)
    expect(repository.upsertModelByKey).not.toHaveBeenCalled()
    expect(repository.upsertHarnessByKey).not.toHaveBeenCalled()
    expect(repository.createSyncRun).not.toHaveBeenCalled()
  })

  it('creates harness data without writing models and records a sync run on apply', async () => {
    repository.findModelRow.mockImplementation(async (key: string) => ({
      id: `aimod_${key}`,
      key,
    }))
    const result = await syncBootstrapAiCatalog({ apply: true })
    expect(result.error).toBeNull()
    expect(repository.upsertModelByKey).not.toHaveBeenCalled()
    expect(repository.upsertModelOrganizationLink).not.toHaveBeenCalled()
    expect(repository.upsertExternalRef).not.toHaveBeenCalled()
    expect(repository.upsertProviderModelBinding).not.toHaveBeenCalled()
    expect(
      repository.upsertHarnessModelBinding.mock.calls.length
    ).toBeGreaterThan(0)
    expect(repository.upsertModelAliasRecord.mock.calls.length).toBeGreaterThan(
      0
    )
    expect(result.data?.bindingsWaitingForModel).toBe(0)
    expect(repository.createSyncRun).toHaveBeenCalledOnce()
    expect(repository.finishSyncRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'completed', errorSummary: null })
    )
  })

  it('skips harness bindings and aliases whose models do not exist yet and reports them', async () => {
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === 'gpt-6.1-sol' ? null : { id: `aimod_${key}`, key }
    )
    const result = await syncBootstrapAiCatalog({ apply: true })
    expect(result.error).toBeNull()
    expect(result.data?.bindingsWaitingForModel).toBeGreaterThan(0)
    const writtenBindingModels =
      repository.upsertHarnessModelBinding.mock.calls.map(
        (call) => (call[0] as { modelKey: string }).modelKey
      )
    expect(writtenBindingModels).not.toContain('gpt-6.1-sol')
    const writtenAliasModels = repository.upsertModelAliasRecord.mock.calls.map(
      (call) => (call[0] as { modelKey: string }).modelKey
    )
    expect(writtenAliasModels).not.toContain('gpt-6.1-sol')
    expect(repository.finishSyncRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        status: 'completed',
        errorSummary: expect.stringContaining('gpt-6.1-sol'),
      })
    )
  })

  it('accepts the grok-4.7-build-fast tool name when grok-4.7 is in the catalog', async () => {
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === 'grok-4.7' ? { id: 'aimod_grok-4.7', key } : null
    )
    const result = await syncBootstrapAiCatalog({ apply: true })
    expect(result.error).toBeNull()
    expect(repository.upsertHarnessModelBinding).toHaveBeenCalledWith(
      expect.objectContaining({
        harnessKey: 'grok-build',
        modelKey: 'grok-4.7',
        rawModelIdentifier: 'grok-4.7-build-fast',
      })
    )
    const summaries = repository.finishSyncRun.mock.calls.map(
      (call) => (call[1] as { errorSummary?: string | null }).errorSummary ?? ''
    )
    expect(summaries.join('\n')).not.toContain('grok-4.7-build-fast')
  })

  it('fill-misses but never overwrites higher-precedence organization rows', async () => {
    repository.findOrganization.mockImplementation(async (key: string) => {
      if (key === 'openai')
        return {
          id: 'aiorg_1',
          key,
          name: 'OpenAI (models.dev)',
          sourceKey: 'models-dev',
          websiteUrl: null,
          documentationUrl: null,
          createdAt: NOW,
        }
      return null
    })
    const result = await syncBootstrapAiCatalog({ apply: true })
    expect(result.error).toBeNull()
    expect(repository.upsertOrganizationByKey).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'openai',
        name: 'OpenAI (models.dev)',
        websiteUrl: 'https://openai.com',
        sourceKey: 'models-dev',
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
