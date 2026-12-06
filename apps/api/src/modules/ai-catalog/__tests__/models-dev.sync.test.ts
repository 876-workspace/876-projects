import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createModelsDevFixture } from '../sources/__fixtures__/models-dev.fixture.js'

const { repository, reconcileExactObservations, syncListPrices } = vi.hoisted(
  () => ({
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
    upsertOrganizationByKey: vi.fn(),
    findAllProviders: vi.fn(),
    createProvidersMany: vi.fn(),
    upsertProviderByKey: vi.fn(),
    findAllModelFamilies: vi.fn(),
    createModelFamiliesMany: vi.fn(),
    updateModelFamilyByKey: vi.fn(),
    findAllModels: vi.fn(),
    createModelsMany: vi.fn(),
    upsertModelByKey: vi.fn(),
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
  reconcileExactObservations: vi.fn(),
  syncListPrices: vi.fn(),
}))

vi.mock('../ai-catalog.repository.js', () => repository)
vi.mock('../ai-catalog.reconciliation.js', () => ({
  reconcileExactObservations,
}))
vi.mock('../sources/pricing.js', () => ({
  syncListPrices,
}))

import { syncModelsDevCatalog } from '../sources/models-dev.sync.js'

const NOW = 1796500000n

function jsonResponse(body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  repository.ensureCatalogSource.mockResolvedValue({
    id: 'aicsrc_1',
    key: 'models-dev',
    name: 'models.dev',
    type: 'aggregator',
    enabled: true,
    priority: 750,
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
  repository.findAllCatalogSources.mockResolvedValue([])
  repository.findAllOrganizations.mockResolvedValue([])
  repository.findAllProviders.mockResolvedValue([])
  repository.findAllModelFamilies.mockResolvedValue([])
  repository.findAllModels.mockResolvedValue([])
  repository.findAllExternalRefsBySource.mockResolvedValue([])
  repository.findAllProviderModels.mockResolvedValue([])
  repository.findAllModelOrganizationLinks.mockResolvedValue([])
  reconcileExactObservations.mockResolvedValue({
    resolved: 0,
    examined: 0,
    nextCursor: null,
  })
  syncListPrices.mockResolvedValue({
    opened: 0,
    closed: 0,
    unchanged: 0,
    skippedNoPrice: 0,
  })
})

describe('syncModelsDevCatalog', () => {
  it('handles HTTP 304 not-modified without touching catalog rows', async () => {
    repository.ensureCatalogSource.mockResolvedValue({
      id: 'aicsrc_1',
      key: 'models-dev',
      priority: 750,
      etag: '"etag-123"',
      contentHash: 'abc123',
      lastSuccessfulSyncAt: NOW,
      metadata: null,
    })
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 304 }))

    const summary = await syncModelsDevCatalog({ apply: true, fetcher })

    expect(summary.status).toBe('not-modified')
    expect(fetcher).toHaveBeenCalledWith(
      'https://models.dev/catalog.json',
      expect.objectContaining({
        headers: expect.objectContaining({ 'If-None-Match': '"etag-123"' }),
      })
    )
    expect(repository.updateCatalogSourceSyncState).toHaveBeenCalledWith(
      'models-dev',
      expect.objectContaining({ lastCheckedAt: expect.any(BigInt) })
    )
    expect(repository.createModelsMany).not.toHaveBeenCalled()
    expect(repository.finishSyncRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        status: 'succeeded',
        entitiesSeen: 0,
        errorSummary: 'not-modified',
      })
    )
  })

  it('treats an identical contentHash on HTTP 200 as not-modified', async () => {
    const payload = createModelsDevFixture()
    const raw = JSON.stringify(payload)
    const hash = createHash('sha256').update(raw).digest('hex')

    repository.ensureCatalogSource.mockResolvedValue({
      id: 'aicsrc_1',
      key: 'models-dev',
      priority: 750,
      etag: '"old-etag"',
      contentHash: hash,
      lastSuccessfulSyncAt: NOW,
      metadata: null,
    })
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(raw, { status: 200, headers: { etag: '"new-etag"' } })
      )

    const summary = await syncModelsDevCatalog({ apply: true, fetcher })

    expect(summary.status).toBe('not-modified')
    expect(summary.contentHash).toBe(hash)
    expect(repository.createModelsMany).not.toHaveBeenCalled()
    expect(repository.finishSyncRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        status: 'succeeded',
        errorSummary: 'not-modified',
      })
    )
  })

  it('falls back to the bundled snapshot when fetch fails and source has never succeeded', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('network down'))
    const loadSnapshot = vi.fn().mockResolvedValue({
      generatedAt: '2026-12-06T00:00:00.000Z',
      ...createModelsDevFixture(),
    })

    const summary = await syncModelsDevCatalog({
      apply: true,
      fetcher,
      loadSnapshot,
    })

    expect(summary.status).toBe('succeeded')
    expect(summary.origin).toBe('snapshot')
    expect(loadSnapshot).toHaveBeenCalledOnce()
    expect(summary.counts.models.created).toBe(7)
    expect(repository.createModelsMany).toHaveBeenCalledOnce()
    expect(repository.updateCatalogSourceSyncState).toHaveBeenLastCalledWith(
      'models-dev',
      expect.objectContaining({
        metadata: expect.objectContaining({
          origin: 'snapshot',
          snapshotGeneratedAt: '2026-12-06T00:00:00.000Z',
        }),
      })
    )
    expect(repository.finishSyncRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'succeeded' })
    )
  })

  it('fails without using the snapshot or mutating data when source has succeeded before', async () => {
    repository.ensureCatalogSource.mockResolvedValue({
      id: 'aicsrc_1',
      key: 'models-dev',
      priority: 750,
      etag: '"etag-1"',
      contentHash: 'hash-1',
      lastSuccessfulSyncAt: NOW,
      metadata: { origin: 'live' },
    })
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('', { status: 503 }))
    const loadSnapshot = vi.fn()

    const summary = await syncModelsDevCatalog({
      apply: true,
      fetcher,
      loadSnapshot,
    })

    expect(summary.status).toBe('failed')
    expect(summary.error).toContain('503')
    expect(loadSnapshot).not.toHaveBeenCalled()
    expect(repository.createModelsMany).not.toHaveBeenCalled()
    expect(repository.withCatalogTransaction).not.toHaveBeenCalled()
    expect(repository.finishSyncRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        status: 'failed',
        failures: 1,
        errorSummary: expect.stringContaining('503'),
      })
    )
  })

  it('computes all counts without writing anything when apply is false', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        jsonResponse(createModelsDevFixture(), { etag: '"e1"' })
      )

    const summary = await syncModelsDevCatalog({ apply: false, fetcher })

    expect(summary.status).toBe('succeeded')
    expect(summary.apply).toBe(false)
    expect(summary.counts.organizations.created).toBe(5)
    expect(summary.counts.providers.created).toBe(6)
    expect(summary.counts.models.created).toBe(7)
    expect(summary.counts.providerModels.created).toBe(6)
    expect(summary.unmatchedOfferings).toBe(2)

    expect(repository.ensureCatalogSource).not.toHaveBeenCalled()
    expect(repository.createSyncRun).not.toHaveBeenCalled()
    expect(repository.finishSyncRun).not.toHaveBeenCalled()
    expect(repository.withCatalogTransaction).not.toHaveBeenCalled()
    expect(repository.createOrganizationsMany).not.toHaveBeenCalled()
    expect(repository.createProvidersMany).not.toHaveBeenCalled()
    expect(repository.createModelFamiliesMany).not.toHaveBeenCalled()
    expect(repository.createModelsMany).not.toHaveBeenCalled()
    expect(repository.createExternalRefsMany).not.toHaveBeenCalled()
    expect(repository.createProviderModelsMany).not.toHaveBeenCalled()
    expect(reconcileExactObservations).not.toHaveBeenCalled()
  })

  it('counts malformed entities while applying valid ones, adopts seed rows, protects manual families, and pages reconciliation', async () => {
    const fixture = createModelsDevFixture()
    const payload = {
      providers: fixture.providers,
      models: {
        ...fixture.models,
        'broken/model-without-name': { id: 'broken/model-without-name' },
      },
    }

    repository.findAllModelFamilies.mockResolvedValue([
      {
        id: 'aifam_manual',
        key: 'claude-opus',
        name: 'My Curated Opus',
        developerOrgKey: 'anthropic',
        parentKey: null,
        sourceKey: 'manual',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ])
    repository.findAllModels.mockResolvedValue([
      {
        id: 'aimod_seed',
        key: 'gpt-6.2-sol',
        name: 'GPT-6.2 Sol (Seed)',
        providerKey: 'openai',
        iconKey: 'openai',
        aliases: ['sol-6.2'],
        familyKey: null,
        description: null,
        knowledgeCutoff: null,
        openWeights: null,
        lastUpdatedAt: null,
        upstreamModelId: null,
        developerOrgKey: 'openai',
        lifecycle: 'active',
        recordClass: 'canonical',
        verificationStatus: 'unverified',
        capabilities: {},
        contextWindow: 500000,
        maxOutputTokens: null,
        releasedAt: null,
        deprecatedAt: null,
        documentationUrl: null,
        sourceKey: 'seed',
        firstSeenAt: NOW,
        lastSeenAt: NOW,
        lastVerifiedAt: null,
        metadata: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ])

    reconcileExactObservations
      .mockResolvedValueOnce({
        resolved: 2,
        examined: 200,
        nextCursor: 'aiobs_cursor_1',
      })
      .mockResolvedValueOnce({
        resolved: 1,
        examined: 10,
        nextCursor: null,
      })

    const summary = await syncModelsDevCatalog({
      apply: true,
      body: payload,
    })

    expect(summary.status).toBe('succeeded')
    expect(summary.failuresCount).toBe(1)
    expect(summary.failures[0]?.id).toBe('broken/model-without-name')
    expect(summary.counts.models.created).toBe(6)
    expect(summary.counts.models.updated).toBe(1)
    expect(summary.counts.families.skippedByPrecedence).toBe(1)
    expect(summary.reconciledObservations).toBe(3)

    // Seed row adopted in place with sourceKey -> models-dev and aliases preserved
    expect(repository.upsertModelByKey).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'aimod_seed',
        key: 'gpt-6.2-sol',
        sourceKey: 'models-dev',
        aliases: ['sol-6.2'],
        iconKey: 'openai',
      })
    )
    // Manual family untouched
    expect(repository.updateModelFamilyByKey).not.toHaveBeenCalledWith(
      'claude-opus',
      expect.anything()
    )
    // Reconciliation paged until nextCursor is null
    expect(reconcileExactObservations).toHaveBeenCalledTimes(2)
    expect(reconcileExactObservations).toHaveBeenNthCalledWith(
      1,
      200,
      undefined
    )
    expect(reconcileExactObservations).toHaveBeenNthCalledWith(
      2,
      200,
      'aiobs_cursor_1'
    )
  })
})
