import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'

const { mockClient, mockPoolConnect } = vi.hoisted(() => {
  const client = {
    query: vi.fn(),
    release: vi.fn(),
  }
  return {
    mockClient: client,
    mockPoolConnect: vi.fn(async () => client),
  }
})

vi.mock('../../../db/index.js', () => ({
  pool: { connect: mockPoolConnect },
  prisma: {},
}))

import { createAiCatalogInternalRouter } from '../ai-catalog.internal-routes.js'
import { AI_CATALOG_SYNC_ADVISORY_LOCK_KEY } from '../ai-catalog.sync-job.js'
import type { ClaudeBindingSummary } from '../ai-catalog.claude-bindings.js'
import type { BackfillCatalogLogosSummary } from '../ai-catalog.logo-backfill.js'
import type { AiCatalogPlanSeedSummary } from '../ai-catalog.seed.js'
import type { ModelsDevSyncSummary } from '../sources/models-dev.sync.js'
import type { OpenRouterSyncSummary } from '../sources/openrouter.sync.js'

const CRON_SECRET = 'test-cron-secret'
const PLATFORM_TOKEN = 'scoped-platform-token'

function fakeModelsDevSummary(
  reconciliation = { examined: 4, resolved: 1, executionsUpdated: 3 }
): ModelsDevSyncSummary {
  const zero = {
    seen: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    skippedByPrecedence: 0,
    conflicted: 0,
  }
  return {
    source: 'models-dev',
    status: 'not-modified',
    origin: 'live',
    runId: 'aicsr_1',
    apply: true,
    etag: '"e1"',
    contentHash: 'hash',
    counts: {
      organizations: zero,
      providers: zero,
      families: zero,
      models: zero,
      externalRefs: zero,
      providerModels: zero,
    },
    aliasesAdded: 0,
    unmatchedOfferings: 0,
    conflictsCount: 0,
    conflicts: [],
    failuresCount: 0,
    failures: [],
    reconciledObservations: reconciliation.resolved,
    reconciliation,
    error: null,
    durationMs: 12,
  }
}

function fakeOpenRouterSummary(
  reconciliation = { examined: 3, resolved: 2, executionsUpdated: 5 }
): OpenRouterSyncSummary {
  const zero = {
    seen: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    skippedByPrecedence: 0,
    conflicted: 0,
  }
  return {
    source: 'openrouter',
    status: 'succeeded',
    origin: 'live',
    runId: 'aicsr_2',
    apply: true,
    contentHash: 'hash-or',
    counts: {
      organizations: zero,
      providers: zero,
      models: zero,
      externalRefs: zero,
      providerModels: zero,
    },
    resolution: {
      byProviderModel: 0,
      byExternalRef: 0,
      byHuggingFace: 0,
      byNormalizedKey: 0,
      created: 0,
    },
    skipped: {
      rollingAlias: 0,
      batchVariant: 0,
      freeVariantAliased: 0,
      freeVariantUnmatched: 0,
    },
    conflictsCount: 0,
    conflicts: [],
    failuresCount: 0,
    failures: [],
    reconciledObservations: reconciliation.resolved,
    reconciliation,
    error: null,
    durationMs: 18,
  }
}

function fakePlanSeedSummary(): AiCatalogPlanSeedSummary {
  return {
    plansCreated: 3,
    plansUpdated: 1,
    tenantPlansMerged: 0,
    subscriptionsRepointed: 0,
  }
}

function fakeLogoBackfillSummary(): BackfillCatalogLogosSummary {
  return {
    apply: true,
    organizationsUpdated: 2,
    providersUpdated: 5,
    modelsUpdated: 10,
  }
}

function fakeExecutionBackfillSummary() {
  return {
    examined: 0,
    updated: 0,
    unresolved: [],
  }
}

const EXTRA_RATES = {
  file: 'read' as const,
  updated: 2,
  replaced: 0,
  unchanged: 5,
  mismatched: [],
}

function buildApp(deps: {
  runModelsDevSync: () => Promise<ModelsDevSyncSummary>
  runOpenRouterSync?: () => Promise<OpenRouterSyncSummary>
  runSeedPlans?: () => Promise<AiCatalogPlanSeedSummary>
  runLogoBackfill?: () => Promise<BackfillCatalogLogosSummary>
  runClaudeBindings?: () => Promise<ClaudeBindingSummary>
  runBackfill?: () => Promise<ReturnType<typeof fakeExecutionBackfillSummary>>
}) {
  const app = express()
  app.use(
    '/internal',
    createAiCatalogInternalRouter({
      runModelsDevSync: deps.runModelsDevSync,
      runOpenRouterSync:
        deps.runOpenRouterSync ?? (async () => fakeOpenRouterSummary()),
      runExtraRates: async () => EXTRA_RATES,
      runSeedPlans: deps.runSeedPlans ?? (async () => fakePlanSeedSummary()),
      runClaudeBindings:
        deps.runClaudeBindings ?? (async () => ({ created: [] })),
      runLogoBackfill:
        deps.runLogoBackfill ?? (async () => fakeLogoBackfillSummary()),
      runBackfill:
        deps.runBackfill ?? (async () => fakeExecutionBackfillSummary()),
    })
  )
  app.use(errorHandler)
  return app
}

beforeEach(() => {
  vi.clearAllMocks()
  mockClient.query.mockReset()
  mockClient.release.mockReset()
  process.env.CRON_SECRET = CRON_SECRET
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      [PLATFORM_TOKEN]: fakePrincipal({
        scopes: ['projects.platform.manage'],
      }),
    })
  )
})

afterEach(() => {
  delete process.env.CRON_SECRET
  setServiceAuthenticatorForTests(null)
})

describe('GET /internal/ai-catalog/sync', () => {
  it('enforces requireInternalKeyOrCron guard', async () => {
    const runModelsDevSync = vi.fn(async () => fakeModelsDevSummary())
    const runOpenRouterSync = vi.fn(async () => fakeOpenRouterSummary())
    const runSeedPlans = vi.fn(async () => fakePlanSeedSummary())
    const runLogoBackfill = vi.fn(async () => fakeLogoBackfillSummary())
    const app = buildApp({
      runModelsDevSync,
      runOpenRouterSync,
      runSeedPlans,
      runLogoBackfill,
    })

    const res = await request(app).get('/internal/ai-catalog/sync')
    expect(res.status).toBe(401)
    expect(runModelsDevSync).not.toHaveBeenCalled()
    expect(runOpenRouterSync).not.toHaveBeenCalled()
    expect(runSeedPlans).not.toHaveBeenCalled()
    expect(runLogoBackfill).not.toHaveBeenCalled()
  })

  it('acquires the advisory lock, runs models.dev, OpenRouter, shared plans, logo backfill and execution backfill, returns all results, and releases the lock', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ locked: true }] })
      .mockResolvedValueOnce({ rows: [{ pg_advisory_unlock: true }] })
    const order: string[] = []
    const modelsDevSummary = fakeModelsDevSummary({
      examined: 4,
      resolved: 1,
      executionsUpdated: 3,
    })
    const openRouterSummary = fakeOpenRouterSummary({
      examined: 3,
      resolved: 2,
      executionsUpdated: 5,
    })
    const planSummary = fakePlanSeedSummary()
    const logoSummary = fakeLogoBackfillSummary()
    const executionBackfill = fakeExecutionBackfillSummary()
    const runModelsDevSync = vi.fn(async () => {
      order.push('models-dev')
      return modelsDevSummary
    })
    const runOpenRouterSync = vi.fn(async () => {
      order.push('openrouter')
      return openRouterSummary
    })
    const claudeSummary: ClaudeBindingSummary = {
      created: [
        { harnessKey: 'claude-code', rawModelIdentifier: 'claude-sonnet-5-6' },
      ],
    }
    const runClaudeBindings = vi.fn(async () => {
      order.push('claude-bindings')
      return claudeSummary
    })
    const runSeedPlans = vi.fn(async () => {
      order.push('plans')
      return planSummary
    })
    const runLogoBackfill = vi.fn(async () => {
      order.push('logos')
      return logoSummary
    })
    const runBackfill = vi.fn(async () => {
      order.push('backfill')
      return executionBackfill
    })
    const app = buildApp({
      runModelsDevSync,
      runOpenRouterSync,
      runClaudeBindings,
      runSeedPlans,
      runLogoBackfill,
      runBackfill,
    })

    const res = await request(app)
      .get('/internal/ai-catalog/sync')
      .set('Authorization', `Bearer ${CRON_SECRET}`)

    expect(res.status).toBe(200)
    expect(order).toEqual([
      'models-dev',
      'openrouter',
      'claude-bindings',
      'plans',
      'logos',
      'backfill',
    ])
    expect(res.body).toEqual({
      object: 'ai_catalog_sync',
      runs: [modelsDevSummary, openRouterSummary],
      reconciliation: {
        examined: 7,
        resolved: 3,
        executionsUpdated: 8,
      },
      extraRates: { status: 'succeeded', summary: EXTRA_RATES, error: null },
      claudeBindings: {
        status: 'succeeded',
        summary: claudeSummary,
        error: null,
      },
      plans: {
        status: 'succeeded',
        summary: planSummary,
        error: null,
      },
      logos: {
        status: 'succeeded',
        summary: logoSummary,
        error: null,
      },
      backfill: executionBackfill,
    })
    expect(runModelsDevSync).toHaveBeenCalledOnce()
    expect(runOpenRouterSync).toHaveBeenCalledOnce()
    expect(runClaudeBindings).toHaveBeenCalledOnce()
    expect(runSeedPlans).toHaveBeenCalledOnce()
    expect(runLogoBackfill).toHaveBeenCalledOnce()
    expect(runBackfill).toHaveBeenCalledOnce()
    expect(mockClient.query).toHaveBeenNthCalledWith(
      1,
      'SELECT pg_try_advisory_lock($1::bigint) AS locked',
      [AI_CATALOG_SYNC_ADVISORY_LOCK_KEY.toString()]
    )
    expect(mockClient.query).toHaveBeenNthCalledWith(
      2,
      'SELECT pg_advisory_unlock($1::bigint)',
      [AI_CATALOG_SYNC_ADVISORY_LOCK_KEY.toString()]
    )
    expect(mockClient.release).toHaveBeenCalledOnce()
  })

  it('reports a failure in shared plan seeding without discarding sync results or skipping logo backfill', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ locked: true }] })
      .mockResolvedValueOnce({ rows: [{ pg_advisory_unlock: true }] })
    const modelsDevSummary = fakeModelsDevSummary()
    const openRouterSummary = fakeOpenRouterSummary()
    const logoSummary = fakeLogoBackfillSummary()
    const runSeedPlans = vi.fn(async () => {
      throw new Error('plan seed failed')
    })
    const runLogoBackfill = vi.fn(async () => logoSummary)
    const app = buildApp({
      runModelsDevSync: async () => modelsDevSummary,
      runOpenRouterSync: async () => openRouterSummary,
      runSeedPlans,
      runLogoBackfill,
    })

    const res = await request(app)
      .get('/internal/ai-catalog/sync')
      .set('Authorization', `Bearer ${CRON_SECRET}`)

    expect(res.status).toBe(200)
    expect(res.body.runs).toEqual([modelsDevSummary, openRouterSummary])
    expect(res.body.plans).toEqual({
      status: 'failed',
      summary: null,
      error: 'plan seed failed',
    })
    expect(res.body.logos).toEqual({
      status: 'succeeded',
      summary: logoSummary,
      error: null,
    })
    expect(runLogoBackfill).toHaveBeenCalledOnce()
    expect(mockClient.release).toHaveBeenCalledOnce()
  })

  it('reports a failure in Claude binding without discarding sync results or skipping later steps', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ locked: true }] })
      .mockResolvedValueOnce({ rows: [{ pg_advisory_unlock: true }] })
    const runSeedPlans = vi.fn(async () => fakePlanSeedSummary())
    const app = buildApp({
      runModelsDevSync: async () => fakeModelsDevSummary(),
      runClaudeBindings: async () => {
        throw new Error('Conflicting harness model identity: harness x')
      },
      runSeedPlans,
    })

    const res = await request(app)
      .get('/internal/ai-catalog/sync')
      .set('Authorization', `Bearer ${CRON_SECRET}`)

    expect(res.status).toBe(200)
    expect(res.body.claudeBindings).toEqual({
      status: 'failed',
      summary: null,
      error: 'Conflicting harness model identity: harness x',
    })
    expect(runSeedPlans).toHaveBeenCalledOnce()
  })

  it('returns a safe non-success response when both catalog sources fail', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ locked: true }] })
      .mockResolvedValueOnce({ rows: [{ pg_advisory_unlock: true }] })
    const app = buildApp({
      runModelsDevSync: async () => ({
        ...fakeModelsDevSummary(),
        status: 'failed',
        error: 'private upstream error',
      }),
      runOpenRouterSync: async () => ({
        ...fakeOpenRouterSummary(),
        status: 'failed',
        error: 'private database error',
      }),
    })

    const res = await request(app)
      .get('/internal/ai-catalog/sync')
      .set('Authorization', `Bearer ${CRON_SECRET}`)

    expect(res.status).toBe(500)
    expect(res.body).toEqual({
      error: {
        code: 'projects/internal-error',
        message: 'Something went wrong. Please try again.',
      },
      failedSources: ['models-dev', 'openrouter'],
    })
    expect(mockClient.release).toHaveBeenCalledOnce()
  })

  it.each(['models-dev', 'openrouter'] as const)(
    'returns 200 with the failed %s run when the other source succeeds',
    async (failedSource) => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ locked: true }] })
        .mockResolvedValueOnce({ rows: [{ pg_advisory_unlock: true }] })
      const modelsDevSummary = fakeModelsDevSummary()
      const openRouterSummary = fakeOpenRouterSummary()
      const failedRun =
        failedSource === 'models-dev' ? modelsDevSummary : openRouterSummary
      failedRun.status = 'failed'
      failedRun.error = 'Catalogue HTTP 503'
      const app = buildApp({
        runModelsDevSync: async () => modelsDevSummary,
        runOpenRouterSync: async () => openRouterSummary,
      })

      const res = await request(app)
        .get('/internal/ai-catalog/sync')
        .set('Authorization', `Bearer ${CRON_SECRET}`)

      expect(res.status).toBe(200)
      expect(res.body.runs).toEqual([modelsDevSummary, openRouterSummary])
      expect(mockClient.release).toHaveBeenCalledOnce()
    }
  )

  it('reports a failure in logo backfill without discarding sync results or shared plan summary', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ locked: true }] })
      .mockResolvedValueOnce({ rows: [{ pg_advisory_unlock: true }] })
    const modelsDevSummary = fakeModelsDevSummary()
    const openRouterSummary = fakeOpenRouterSummary()
    const planSummary = fakePlanSeedSummary()
    const runSeedPlans = vi.fn(async () => planSummary)
    const runLogoBackfill = vi.fn(async () => {
      throw new Error('logo backfill failed')
    })
    const app = buildApp({
      runModelsDevSync: async () => modelsDevSummary,
      runOpenRouterSync: async () => openRouterSummary,
      runSeedPlans,
      runLogoBackfill,
    })

    const res = await request(app)
      .get('/internal/ai-catalog/sync')
      .set('Authorization', `Bearer ${CRON_SECRET}`)

    expect(res.status).toBe(200)
    expect(res.body.runs).toEqual([modelsDevSummary, openRouterSummary])
    expect(res.body.plans).toEqual({
      status: 'succeeded',
      summary: planSummary,
      error: null,
    })
    expect(res.body.logos).toEqual({
      status: 'failed',
      summary: null,
      error: 'logo backfill failed',
    })
    expect(runSeedPlans).toHaveBeenCalledOnce()
    expect(mockClient.release).toHaveBeenCalledOnce()
  })

  it('returns { skipped: "already-running" } when the advisory lock is already held', async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [{ locked: false }] })
    const runModelsDevSync = vi.fn(async () => fakeModelsDevSummary())
    const runOpenRouterSync = vi.fn(async () => fakeOpenRouterSummary())
    const runSeedPlans = vi.fn(async () => fakePlanSeedSummary())
    const runLogoBackfill = vi.fn(async () => fakeLogoBackfillSummary())
    const app = buildApp({
      runModelsDevSync,
      runOpenRouterSync,
      runSeedPlans,
      runLogoBackfill,
    })

    const res = await request(app)
      .get('/internal/ai-catalog/sync')
      .set('x-876-service-token', PLATFORM_TOKEN)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ skipped: 'already-running' })
    expect(runModelsDevSync).not.toHaveBeenCalled()
    expect(runOpenRouterSync).not.toHaveBeenCalled()
    expect(runSeedPlans).not.toHaveBeenCalled()
    expect(runLogoBackfill).not.toHaveBeenCalled()
    expect(mockClient.query).toHaveBeenCalledTimes(1)
    expect(mockClient.release).toHaveBeenCalledOnce()
  })

  it('releases the advisory lock in finally even when sync throws', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ locked: true }] })
      .mockResolvedValueOnce({ rows: [{ pg_advisory_unlock: true }] })
    const runModelsDevSync = vi.fn(async () => {
      throw new Error('boom')
    })
    const app = buildApp({ runModelsDevSync })

    const res = await request(app)
      .get('/internal/ai-catalog/sync')
      .set('Authorization', `Bearer ${CRON_SECRET}`)

    expect(res.status).toBe(500)
    expect(mockClient.query).toHaveBeenNthCalledWith(
      2,
      'SELECT pg_advisory_unlock($1::bigint)',
      [AI_CATALOG_SYNC_ADVISORY_LOCK_KEY.toString()]
    )
    expect(mockClient.release).toHaveBeenCalledOnce()
  })
})
