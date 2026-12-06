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

import {
  AI_CATALOG_SYNC_ADVISORY_LOCK_KEY,
  createAiCatalogInternalRouter,
} from '../ai-catalog.internal-routes.js'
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

function buildApp(
  runModelsDevSync: () => Promise<ModelsDevSyncSummary>,
  runOpenRouterSync: () => Promise<OpenRouterSyncSummary> = async () =>
    fakeOpenRouterSummary()
) {
  const app = express()
  app.use(
    '/internal',
    createAiCatalogInternalRouter({ runModelsDevSync, runOpenRouterSync })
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
    const app = buildApp(runModelsDevSync, runOpenRouterSync)

    const res = await request(app).get('/internal/ai-catalog/sync')
    expect(res.status).toBe(401)
    expect(runModelsDevSync).not.toHaveBeenCalled()
    expect(runOpenRouterSync).not.toHaveBeenCalled()
  })

  it('acquires the advisory lock, runs models.dev then OpenRouter, returns reconciliation totals, and releases the lock', async () => {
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
    const runModelsDevSync = vi.fn(async () => {
      order.push('models-dev')
      return modelsDevSummary
    })
    const runOpenRouterSync = vi.fn(async () => {
      order.push('openrouter')
      return openRouterSummary
    })
    const app = buildApp(runModelsDevSync, runOpenRouterSync)

    const res = await request(app)
      .get('/internal/ai-catalog/sync')
      .set('Authorization', `Bearer ${CRON_SECRET}`)

    expect(res.status).toBe(200)
    expect(order).toEqual(['models-dev', 'openrouter'])
    expect(res.body).toEqual({
      object: 'ai_catalog_sync',
      runs: [modelsDevSummary, openRouterSummary],
      reconciliation: {
        examined: 7,
        resolved: 3,
        executionsUpdated: 8,
      },
    })
    expect(runModelsDevSync).toHaveBeenCalledOnce()
    expect(runOpenRouterSync).toHaveBeenCalledOnce()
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

  it('returns { skipped: "already-running" } when the advisory lock is already held', async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [{ locked: false }] })
    const runModelsDevSync = vi.fn(async () => fakeModelsDevSummary())
    const runOpenRouterSync = vi.fn(async () => fakeOpenRouterSummary())
    const app = buildApp(runModelsDevSync, runOpenRouterSync)

    const res = await request(app)
      .get('/internal/ai-catalog/sync')
      .set('x-876-service-token', PLATFORM_TOKEN)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ skipped: 'already-running' })
    expect(runModelsDevSync).not.toHaveBeenCalled()
    expect(runOpenRouterSync).not.toHaveBeenCalled()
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
    const app = buildApp(runModelsDevSync)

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
