import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'

const { mockDb, deliveryMod } = vi.hoisted(() => ({
  deliveryMod: { resolveEnabledTenant: vi.fn() },
  mockDb: {
    aiModelObservation: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    execution: {
      groupBy: vi.fn(),
      updateMany: vi.fn(),
    },
    aiModelFamily: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    aiModel: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    aiCatalogSource: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    aiCatalogSyncRun: {
      findMany: vi.fn(),
    },
    aiCatalogExternalRef: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

vi.mock('../../../db/index.js', () => ({
  prisma: mockDb,
  pool: { connect: vi.fn() },
}))
vi.mock('../../delivery/index.js', () => deliveryMod)

import { applyManualOverrides, mergeCatalogEntity } from '../ai-catalog.merge.js'
import { countAffectedExecutionsForObservations } from '../ai-catalog.observation-repository.js'
import { createPlatformAiCatalogRouter } from '../ai-catalog.platform-routes.js'
import {
  listDeprecations,
  lookupObservation,
  updatePlatformFamily,
  updatePlatformModel,
} from '../ai-catalog.service.js'

const NOW = 1_800_000_000n
const PLATFORM_TOKEN = 'tok-platform-manage'
const ORG_ONLY_TOKEN = 'tok-org-only'

function buildPlatformApp(
  deps?: Parameters<typeof createPlatformAiCatalogRouter>[0]
) {
  const app = express()
  app.use(express.json())
  app.use('/v1/platform', createPlatformAiCatalogRouter(deps))
  app.use(errorHandler)
  return app
}

beforeEach(() => {
  vi.clearAllMocks()
  deliveryMod.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tnt_1' },
    error: null,
  })
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      [PLATFORM_TOKEN]: fakePrincipal({
        scopes: ['projects.platform.manage'],
      }),
      [ORG_ONLY_TOKEN]: fakePrincipal({
        organizationId: 'org_1',
        scopes: ['projects.platform.manage'],
      }),
    })
  )
})

afterEach(() => {
  setServiceAuthenticatorForTests(null)
})

describe('observation inbox affected execution count', () => {
  it('computes affected executions across observations with one grouped query', async () => {
    mockDb.execution.groupBy.mockResolvedValue([
      {
        harnessKey: 'codex-cli',
        routeKey: 'native',
        rawModelIdentifier: 'custom/alpha',
        modelKey: null,
        _count: 7,
      },
      {
        harnessKey: 'codex-cli',
        routeKey: 'native',
        rawModelIdentifier: null,
        modelKey: 'custom/alpha',
        _count: 3,
      },
      {
        harnessKey: 'claude-code',
        routeKey: null,
        rawModelIdentifier: 'weird-model',
        modelKey: 'weird-model',
        _count: 4,
      },
    ])

    const counts = await countAffectedExecutionsForObservations('tnt_1', [
      {
        id: 'obs_1',
        rawModelIdentifier: 'custom/alpha',
        harnessKey: 'codex-cli',
        routeKey: 'native',
        reportedProviderKey: null,
      },
      {
        id: 'obs_2',
        rawModelIdentifier: 'weird-model',
        harnessKey: 'claude-code',
        routeKey: null,
        reportedProviderKey: null,
      },
      {
        id: 'obs_3',
        rawModelIdentifier: 'custom/alpha',
        harnessKey: 'codex-cli',
        routeKey: 'native',
        reportedProviderKey: 'openrouter',
      },
    ])

    expect(mockDb.execution.groupBy).toHaveBeenCalledTimes(1)
    expect(counts.get('obs_1')).toBe(10)
    expect(counts.get('obs_2')).toBe(4)
    expect(counts.get('obs_3')).toBeUndefined()
  })
})

describe('platform catalog routes authorization', () => {
  it('forbids organization-bound tokens without platform scope on every platform route', async () => {
    const runModelsDevSync = vi.fn()
    const runOpenRouterSync = vi.fn()
    const app = buildPlatformApp({
      withLock: async (_key, work) => ({ acquired: true, value: await work() }),
      runModelsDevSync,
      runOpenRouterSync,
    })

    const syncRes = await request(app)
      .post('/v1/platform/ai-catalog/sync')
      .set('x-876-service-token', ORG_ONLY_TOKEN)
    expect(syncRes.status).toBe(403)
    expect(syncRes.body.error.code).toBe('projects/forbidden')
    expect(runModelsDevSync).not.toHaveBeenCalled()

    const famRes = await request(app)
      .patch('/v1/platform/ai-catalog/families/claude-opus')
      .set('x-876-service-token', ORG_ONLY_TOKEN)
      .send({ name: 'Claude Opus' })
    expect(famRes.status).toBe(403)
    expect(famRes.body.error.code).toBe('projects/forbidden')

    const modelRes = await request(app)
      .patch('/v1/platform/ai-catalog/models/gpt-6-sol')
      .set('x-876-service-token', ORG_ONLY_TOKEN)
      .send({ name: 'GPT 6 Sol' })
    expect(modelRes.status).toBe(403)
    expect(modelRes.body.error.code).toBe('projects/forbidden')

    const runsRes = await request(app)
      .get('/v1/platform/ai-catalog/sync-runs')
      .set('x-876-service-token', ORG_ONLY_TOKEN)
    expect(runsRes.status).toBe(403)
    expect(runsRes.body.error.code).toBe('projects/forbidden')
  })

  it('allows platform scope on sync-runs and filters by source and limit', async () => {
    mockDb.aiCatalogSyncRun.findMany.mockResolvedValue([
      {
        id: 'run_1',
        sourceKey: 'models-dev',
        startedAt: NOW,
        completedAt: NOW + 5n,
        status: 'succeeded',
        entitiesSeen: 100,
        entitiesCreated: 2,
        entitiesUpdated: 5,
        entitiesUnchanged: 93,
        entitiesSkippedByPrecedence: 0,
        aliasesAdded: 0,
        conflicts: 0,
        failures: 0,
        errorSummary: null,
      },
    ])

    const app = buildPlatformApp()
    const res = await request(app)
      .get('/v1/platform/ai-catalog/sync-runs?source=models-dev&limit=10')
      .set('x-876-service-token', PLATFORM_TOKEN)

    expect(res.status).toBe(200)
    expect(res.body.data.data).toHaveLength(1)
    expect(res.body.data.data[0]).toMatchObject({
      id: 'run_1',
      sourceKey: 'models-dev',
      notModified: false,
    })
    expect(mockDb.aiCatalogSyncRun.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sourceKey: 'models-dev' },
        take: 11,
      })
    )
  })
})

describe('platform family editing and cycle protection', () => {
  it('refuses a self-parent and an indirect parent cycle with projects/ai-family-cycle', async () => {
    mockDb.aiModelFamily.findUnique.mockResolvedValue({
      id: 'fam_a',
      key: 'claude',
      name: 'Claude',
      developerOrgKey: 'anthropic',
      parentKey: null,
      sourceKey: 'models-dev',
      createdAt: NOW,
      updatedAt: NOW,
    })
    mockDb.aiModelFamily.findMany.mockResolvedValue([
      {
        id: 'fam_a',
        key: 'claude',
        name: 'Claude',
        developerOrgKey: 'anthropic',
        parentKey: null,
      },
      {
        id: 'fam_b',
        key: 'claude-opus',
        name: 'Claude Opus',
        developerOrgKey: 'anthropic',
        parentKey: 'claude',
      },
      {
        id: 'fam_c',
        key: 'claude-opus-5',
        name: 'Claude Opus 5',
        developerOrgKey: 'anthropic',
        parentKey: 'claude-opus',
      },
    ])

    const selfCycle = await updatePlatformFamily('claude', {
      parentKey: 'claude',
    })
    expect(selfCycle.error?.code).toBe('projects/ai-family-cycle')

    const deepCycle = await updatePlatformFamily('claude', {
      parentKey: 'claude-opus-5',
    })
    expect(deepCycle.error?.code).toBe('projects/ai-family-cycle')
    expect(mockDb.aiModelFamily.update).not.toHaveBeenCalled()
  })

  it('writes sourceKey: manual when renaming or reparenting a family', async () => {
    mockDb.aiModelFamily.findUnique.mockResolvedValue({
      id: 'fam_b',
      key: 'claude-opus',
      name: 'Claude Opus',
      developerOrgKey: 'anthropic',
      parentKey: null,
      sourceKey: 'models-dev',
      createdAt: NOW,
      updatedAt: NOW,
    })
    mockDb.aiModelFamily.findMany.mockResolvedValue([
      {
        id: 'fam_a',
        key: 'claude',
        name: 'Claude',
        developerOrgKey: 'anthropic',
        parentKey: null,
      },
      {
        id: 'fam_b',
        key: 'claude-opus',
        name: 'Claude Opus',
        developerOrgKey: 'anthropic',
        parentKey: null,
      },
    ])
    mockDb.aiModelFamily.update.mockResolvedValue({
      id: 'fam_b',
      key: 'claude-opus',
      name: 'Claude Opus Series',
      developerOrgKey: 'anthropic',
      parentKey: 'claude',
      sourceKey: 'manual',
      createdAt: NOW,
      updatedAt: NOW + 10n,
    })

    const res = await updatePlatformFamily('claude-opus', {
      name: 'Claude Opus Series',
      parentKey: 'claude',
    })
    expect(res.error).toBeNull()
    expect(res.data?.sourceKey).toBe('manual')
    expect(res.data?.parentKey).toBe('claude')
    expect(res.data?.changes).toEqual(
      expect.arrayContaining([
        { field: 'name', before: 'Claude Opus', after: 'Claude Opus Series' },
        { field: 'parentKey', before: null, after: 'claude' },
      ])
    )
  })
})

describe('platform model overrides and sync survival', () => {
  it('stores manualOverrides and replacementModelKey while keeping upstream sourceKey', async () => {
    mockDb.aiModel.findFirst
      .mockResolvedValueOnce({
        id: 'aimod_old',
        key: 'claude-3-5-sonnet',
        name: 'Claude 3.5 Sonnet',
        providerKey: 'anthropic',
        iconKey: null,
        aliases: [],
        familyKey: 'claude-sonnet',
        description: 'Old description',
        lifecycle: 'active',
        deprecatedAt: null,
        sourceKey: 'models-dev',
        metadata: { reasoningOptions: ['high'] },
        createdAt: NOW,
        updatedAt: NOW,
      })
      .mockResolvedValueOnce({
        id: 'aimod_new',
        key: 'claude-sonnet-4-6',
      })

    mockDb.aiModel.update.mockImplementation(async ({ data }) => ({
      id: 'aimod_old',
      key: 'claude-3-5-sonnet',
      name: data.name ?? 'Claude 3.5 Sonnet',
      providerKey: 'anthropic',
      iconKey: null,
      aliases: [],
      familyKey: 'claude-sonnet',
      description: data.description ?? 'Old description',
      lifecycle: data.lifecycle ?? 'active',
      deprecatedAt: data.deprecatedAt ?? null,
      sourceKey: 'models-dev',
      metadata: data.metadata,
      createdAt: NOW,
      updatedAt: data.updatedAt,
    }))

    const result = await updatePlatformModel('claude-3-5-sonnet', {
      name: 'Claude 3.5 Sonnet (Legacy)',
      lifecycle: 'deprecated',
      deprecatedAt: 1_801_000_000,
      replacementModelKey: 'claude-sonnet-4-6',
    })

    expect(result.error).toBeNull()
    expect(result.data?.model.sourceKey).toBe('models-dev')
    expect(result.data?.model.lifecycle).toBe('deprecated')
    const savedMetadata = result.data?.model.metadata as Record<string, unknown>
    expect(savedMetadata['replacementModelKey']).toBe('claude-sonnet-4-6')
    expect(savedMetadata['manualOverrides']).toEqual({
      name: 'Claude 3.5 Sonnet (Legacy)',
      lifecycle: 'deprecated',
      deprecatedAt: 1_801_000_000,
      replacementModelKey: 'claude-sonnet-4-6',
    })
  })

  it('preserves manual overrides across a simulated sync merge while allowing upstream updates to non-overridden fields', () => {
    const existing = {
      id: 'aimod_1',
      key: 'claude-3-5-sonnet',
      name: 'Claude 3.5 Sonnet (Custom)',
      providerKey: 'anthropic',
      description: 'Upstream description v1',
      lifecycle: 'deprecated',
      deprecatedAt: 1_801_000_000n,
      contextWindow: 200_000,
      sourceKey: 'models-dev',
      metadata: {
        replacementModelKey: 'claude-sonnet-4-6',
        manualOverrides: {
          name: 'Claude 3.5 Sonnet (Custom)',
          lifecycle: 'deprecated',
          deprecatedAt: 1_801_000_000,
          replacementModelKey: 'claude-sonnet-4-6',
        },
      },
    }

    const incoming = {
      ...existing,
      name: 'Claude 3.5 Sonnet',
      description: 'Upstream description v2',
      lifecycle: 'active',
      deprecatedAt: null,
      contextWindow: 256_000,
      metadata: {
        ...existing.metadata,
        upstreamTag: 'fresh-sync',
      },
    }

    const merged = mergeCatalogEntity({
      existing,
      incoming,
      existingSource: 'models-dev',
      incomingSource: 'models-dev',
    })
    const finalRow = applyManualOverrides(merged.data)

    expect(finalRow.name).toBe('Claude 3.5 Sonnet (Custom)')
    expect(finalRow.lifecycle).toBe('deprecated')
    expect(finalRow.deprecatedAt).toBe(1_801_000_000n)
    expect(
      (finalRow.metadata as Record<string, unknown>)['replacementModelKey']
    ).toBe('claude-sonnet-4-6')
    // Non-overridden upstream fields still update!
    expect(finalRow.description).toBe('Upstream description v2')
    expect(finalRow.contextWindow).toBe(256_000)
    expect(finalRow.sourceKey).toBe('models-dev')
  })
})

describe('Hugging Face observation lookup', () => {
  it('returns parsed metadata, writes huggingface external ref, and never resolves the observation', async () => {
    mockDb.aiModelObservation.findFirst.mockResolvedValue({
      id: 'obs_hf_1',
      tenantId: 'tnt_1',
      rawModelIdentifier: 'meta-llama/Llama-4-Scout',
      normalizedIdentifier: 'meta-llama/llama-4-scout',
      resolutionStatus: 'unresolved',
      resolvedModelKey: null,
      updatedAt: NOW,
    })
    mockDb.aiCatalogExternalRef.findMany.mockResolvedValue([])
    mockDb.aiModel.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'aimod_llama',
        key: 'llama-4-scout',
        developerOrgKey: 'meta-llama',
        providerKey: 'meta-llama',
      })
    mockDb.aiCatalogSource.upsert.mockResolvedValue({ key: 'huggingface' })
    mockDb.aiCatalogExternalRef.findUnique.mockResolvedValue(null)
    mockDb.aiCatalogExternalRef.upsert.mockResolvedValue({
      id: 'ref_1',
      entityType: 'model',
      entityKey: 'llama-4-scout',
      sourceKey: 'huggingface',
      externalId: 'meta-llama/Llama-4-Scout',
    })

    const fakeFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            id: 'meta-llama/Llama-4-Scout',
            author: 'meta-llama',
            sha: '0123456789abcdef0123456789abcdef01234567',
            cardData: {
              license: 'llama4',
              base_model: ['meta-llama/Llama-4-Base'],
            },
            tags: [
              'license:llama4',
              'base_model:finetune:meta-llama/Llama-4-Base',
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
    ) as unknown as typeof fetch

    const res = await lookupObservation('org_1', 'obs_hf_1', {
      fetcher: fakeFetch,
    })

    expect(res.error).toBeNull()
    expect(res.data).toEqual({
      object: 'projects.ai-observation-lookup',
      found: true,
      author: 'meta-llama',
      license: 'llama4',
      baseModels: ['meta-llama/Llama-4-Base'],
      suggestedModelKey: 'llama-4-scout',
    })
    expect(mockDb.aiCatalogExternalRef.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          entityType: 'model',
          entityKey: 'llama-4-scout',
          sourceKey: 'huggingface',
          externalId: 'meta-llama/Llama-4-Scout',
        }),
      })
    )
    expect(mockDb.aiModelObservation.update).not.toHaveBeenCalled()
  })

  it('returns found: false when Hugging Face returns 404', async () => {
    mockDb.aiModelObservation.findFirst.mockResolvedValue({
      id: 'obs_hf_2',
      tenantId: 'tnt_1',
      rawModelIdentifier: 'unknown-org/missing-model',
      normalizedIdentifier: 'unknown-org/missing-model',
      resolutionStatus: 'unresolved',
      resolvedModelKey: null,
      updatedAt: NOW,
    })

    const fakeFetch = vi.fn(
      async () => new Response('Not found', { status: 404 })
    ) as unknown as typeof fetch

    const res = await lookupObservation('org_1', 'obs_hf_2', {
      fetcher: fakeFetch,
    })

    expect(res.error).toBeNull()
    expect(res.data).toEqual({
      object: 'projects.ai-observation-lookup',
      found: false,
      author: null,
      license: null,
      baseModels: [],
      suggestedModelKey: null,
    })
    expect(mockDb.aiCatalogExternalRef.upsert).not.toHaveBeenCalled()
  })
})

describe('organization deprecations query', () => {
  it('returns models used in the last 30 days and models named in the routing policy from one query', async () => {
    mockDb.$queryRaw.mockResolvedValue([
      {
        model_key: 'claude-3-5-sonnet',
        model_name: 'Claude 3.5 Sonnet',
        lifecycle: 'deprecated',
        deprecated_at: NOW - 3600n,
        replacement_model_key: 'claude-sonnet-4-6',
        replacement_model_name: 'Claude Sonnet 4.6',
        executions_30d: 42,
        last_used_at: NOW - 600n,
        in_routing_policy: false,
      },
      {
        model_key: 'gpt-4o-mini',
        model_name: 'GPT-4o mini',
        lifecycle: 'active',
        deprecated_at: NOW + 10n * 86400n,
        replacement_model_key: 'gpt-5-mini',
        replacement_model_name: 'GPT-5 mini',
        executions_30d: 0,
        last_used_at: null,
        in_routing_policy: true,
      },
    ])

    const res = await listDeprecations('org_1')

    expect(res.error).toBeNull()
    expect(mockDb.$queryRaw).toHaveBeenCalledTimes(1)
    expect(res.data).toEqual([
      {
        modelKey: 'claude-3-5-sonnet',
        modelName: 'Claude 3.5 Sonnet',
        lifecycle: 'deprecated',
        deprecatedAt: Number(NOW - 3600n),
        replacementModelKey: 'claude-sonnet-4-6',
        replacementModelName: 'Claude Sonnet 4.6',
        executions30d: 42,
        lastUsedAt: Number(NOW - 600n),
        inRoutingPolicy: false,
      },
      {
        modelKey: 'gpt-4o-mini',
        modelName: 'GPT-4o mini',
        lifecycle: 'active',
        deprecatedAt: Number(NOW + 10n * 86400n),
        replacementModelKey: 'gpt-5-mini',
        replacementModelName: 'GPT-5 mini',
        executions30d: 0,
        lastUsedAt: null,
        inRoutingPolicy: true,
      },
    ])
  })
})
