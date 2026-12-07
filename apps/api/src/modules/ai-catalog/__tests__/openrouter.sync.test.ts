import { createHash } from 'node:crypto'
import { resolveModelLogoKey } from '@876/projects/shared/ai-branding/index'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repository, reconcileAllExactObservations } = vi.hoisted(() => ({
  repository: {
    withCatalogTransaction: vi.fn(async (work: () => Promise<void>) => work()),
    ensureCatalogSource: vi.fn(),
    findCatalogSource: vi.fn(),
    updateCatalogSourceSyncState: vi.fn(),
    createSyncRun: vi.fn(),
    finishSyncRun: vi.fn(),
    findAllCatalogSources: vi.fn(),
    findAllOrganizations: vi.fn(),
    createOrganizationsMany: vi.fn(),
    findAllProviders: vi.fn(),
    createProvidersMany: vi.fn(),
    findAllModels: vi.fn(),
    createModelsMany: vi.fn(),
    findAllExternalRefsBySource: vi.fn(),
    createExternalRefsMany: vi.fn(),
    updateExternalRefById: vi.fn(),
    touchExternalRefsLastSeen: vi.fn(),
    findAllProviderModels: vi.fn(),
    createProviderModelsMany: vi.fn(),
    updateProviderModelById: vi.fn(),
    findAllModelOrganizationLinks: vi.fn(),
    createModelOrganizationLinksMany: vi.fn(),
  },
  reconcileAllExactObservations: vi.fn(),
}))

vi.mock('../ai-catalog.repository.js', () => repository)
vi.mock('../ai-catalog.reconciliation.js', () => ({
  reconcileAllExactObservations,
}))

import { syncOpenRouterCatalog } from '../sources/openrouter.sync.js'

const NOW = 1796500000n

const fixturePayload = {
  data: [
    {
      id: 'anthropic/claude-opus-4.6',
      canonical_slug: 'anthropic/claude-4.6-opus-20260205',
      name: 'Anthropic: Claude Opus 4.6',
      created: 1770219050,
      description: 'OpenRouter description should not overwrite models.dev',
      context_length: 1000000,
      top_provider: { context_length: 1000000, max_completion_tokens: 128000 },
      pricing: { prompt: '0.000005', completion: '0.000025' },
      supported_parameters: ['tools', 'reasoning'],
      architecture: { input_modalities: ['text'], output_modalities: ['text'] },
    },
    {
      id: 'brandnew/flash-1',
      canonical_slug: 'brandnew/flash-1-20261206',
      name: 'BrandNew: Flash 1',
      created: 1796400000,
      description: 'Brand new model before models.dev',
      context_length: 128000,
      top_provider: { context_length: 128000, max_completion_tokens: 16384 },
      pricing: { prompt: '0.0000002', completion: '0.0000008' },
      supported_parameters: ['tools'],
      architecture: { input_modalities: ['text'], output_modalities: ['text'] },
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  repository.ensureCatalogSource.mockResolvedValue({
    id: 'aicsrc_or',
    key: 'openrouter',
    name: 'OpenRouter',
    type: 'aggregator',
    enabled: true,
    priority: 650,
    etag: null,
    contentHash: null,
    lastCheckedAt: null,
    lastSyncAt: null,
    lastSuccessfulSyncAt: null,
    metadata: null,
    createdAt: NOW,
    updatedAt: NOW,
  })
  repository.findCatalogSource.mockResolvedValue(null)
  repository.findAllCatalogSources.mockResolvedValue([
    { key: 'models-dev', priority: 750 },
    { key: 'openrouter', priority: 650 },
  ])
  repository.findAllOrganizations.mockResolvedValue([])
  repository.findAllProviders.mockResolvedValue([])
  repository.findAllModels.mockResolvedValue([])
  repository.findAllExternalRefsBySource.mockResolvedValue([])
  repository.findAllProviderModels.mockResolvedValue([])
  repository.findAllModelOrganizationLinks.mockResolvedValue([])
  reconcileAllExactObservations.mockResolvedValue({
    examined: 0,
    resolved: 0,
    executionsUpdated: 0,
  })
})

describe('syncOpenRouterCatalog', () => {
  it('ends as not-modified when contentHash matches storedSource', async () => {
    const raw = JSON.stringify(fixturePayload)
    const hash = createHash('sha256').update(raw).digest('hex')
    repository.ensureCatalogSource.mockResolvedValue({
      id: 'aicsrc_or',
      key: 'openrouter',
      priority: 650,
      contentHash: hash,
      lastSuccessfulSyncAt: NOW,
    })
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(raw, { status: 200 }))

    const summary = await syncOpenRouterCatalog({ apply: true, fetcher })

    expect(summary.status).toBe('not-modified')
    expect(summary.contentHash).toBe(hash)
    expect(repository.createModelsMany).not.toHaveBeenCalled()
    expect(reconcileAllExactObservations).not.toHaveBeenCalled()
    expect(repository.finishSyncRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        status: 'succeeded',
        errorSummary: 'not-modified',
      })
    )
  })

  it('never overwrites models-dev models or models-dev provider models, creates new models, and reconciles', async () => {
    repository.findAllOrganizations.mockResolvedValue([{ key: 'anthropic' }])
    repository.findAllProviders.mockResolvedValue([
      { key: 'anthropic' },
      { key: 'openrouter' },
    ])
    repository.findAllModels.mockResolvedValue([
      {
        id: 'aimod_claude',
        key: 'claude-opus-4-6',
        developerOrgKey: 'anthropic',
        providerKey: 'anthropic',
        sourceKey: 'models-dev',
      },
    ])
    repository.findAllProviderModels.mockResolvedValue([
      {
        id: 'aipm_md_or',
        providerKey: 'openrouter',
        modelKey: 'claude-opus-4-6',
        routeKey: null,
        routeIdentity: '',
        rawModelIdentifier: 'anthropic/claude-opus-4.6',
        status: 'active',
        optionDescriptors: [],
        sourceKey: 'models-dev',
        firstSeenAt: NOW,
        lastSeenAt: NOW,
        lastVerifiedAt: null,
        metadata: { cost: { input: 5, output: 25 } },
        createdAt: NOW,
        updatedAt: NOW,
      },
    ])
    reconcileAllExactObservations.mockResolvedValue({
      examined: 5,
      resolved: 2,
      executionsUpdated: 7,
    })

    const summary = await syncOpenRouterCatalog({
      apply: true,
      body: fixturePayload,
    })

    expect(summary.status).toBe('succeeded')
    expect(summary.resolution).toEqual({
      byProviderModel: 1,
      byExternalRef: 0,
      byHuggingFace: 0,
      byNormalizedKey: 0,
      created: 1,
    })
    expect(summary.counts.models.created).toBe(1)
    expect(summary.counts.providerModels.created).toBe(1)
    expect(summary.counts.providerModels.skippedByPrecedence).toBe(1)
    expect(summary.reconciliation).toEqual({
      examined: 5,
      resolved: 2,
      executionsUpdated: 7,
    })
    expect(summary.reconciledObservations).toBe(2)

    // Only the new model is created; claude-opus-4-6 is untouched.
    expect(repository.createModelsMany).toHaveBeenCalledWith([
      expect.objectContaining({
        key: 'flash-1',
        developerOrgKey: 'brandnew',
        sourceKey: 'openrouter',
      }),
    ])
    // Higher-priority models-dev provider model is NOT overwritten.
    expect(repository.updateProviderModelById).not.toHaveBeenCalled()
    expect(reconcileAllExactObservations).toHaveBeenCalledOnce()
  })

  it('sets bundled logos on new OpenRouter records and leaves unbundled ones null', async () => {
    const summary = await syncOpenRouterCatalog({
      apply: true,
      body: fixturePayload,
    })

    expect(summary.status).toBe('succeeded')
    expect(repository.createOrganizationsMany).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'anthropic',
          logoKey: 'organizations/anthropic',
        }),
        expect.objectContaining({
          key: 'brandnew',
          logoKey: null,
        }),
      ])
    )
    expect(repository.createProvidersMany).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'anthropic',
          iconKey: 'providers/anthropic',
        }),
        expect.objectContaining({
          key: 'openrouter',
          iconKey: 'providers/openrouter',
        }),
        expect.objectContaining({
          key: 'brandnew',
          iconKey: null,
        }),
      ])
    )
    expect(repository.createModelsMany).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'claude-opus-4.6',
          developerOrgKey: 'anthropic',
          iconKey: 'organizations/anthropic',
        }),
        expect.objectContaining({
          key: 'flash-1',
          developerOrgKey: 'brandnew',
          iconKey: null,
        }),
      ])
    )

    const createdModels = repository.createModelsMany.mock.calls[0]?.[0] as
      | Array<{ key: string; iconKey: string | null }>
      | undefined
    const claude = createdModels?.find((m) => m.key === 'claude-opus-4.6')
    expect(
      resolveModelLogoKey({ model: claude?.key, iconKey: claude?.iconKey })
    ).toBe('models/claude')
  })

  it('supports offline dry-run with skipDatabaseReads', async () => {
    const summary = await syncOpenRouterCatalog({
      apply: false,
      body: fixturePayload,
      skipDatabaseReads: true,
    })

    expect(summary.status).toBe('succeeded')
    expect(summary.apply).toBe(false)
    expect(summary.resolution.created).toBe(2)
    expect(repository.findAllModels).not.toHaveBeenCalled()
    expect(repository.createModelsMany).not.toHaveBeenCalled()
    expect(reconcileAllExactObservations).not.toHaveBeenCalled()
  })
})
