import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'

const { deliveryMod, repository, moduleAccess } = vi.hoisted(() => ({
  deliveryMod: { resolveEnabledTenant: vi.fn() },
  repository: {
    searchCatalogModels: vi.fn(),
  },
  moduleAccess: {
    requireModules: vi.fn(
      () =>
        (
          _req: express.Request,
          _res: express.Response,
          next: express.NextFunction
        ) =>
          next()
    ),
  },
}))

vi.mock('../../delivery/index.js', () => deliveryMod)
vi.mock('../ai-catalog.repository.js', () => repository)
vi.mock('../../../http/module-access.js', () => moduleAccess)

import { createAiCatalogRouter } from '../ai-catalog.routes.js'
import { decodeCatalogSearchCursor } from '../ai-catalog.schemas.js'
import type { CatalogSearchModelRow } from '../ai-catalog.serializers.js'
import { searchCatalog } from '../ai-catalog.service.js'

const NOW = 1788400000n
const PLATFORM_TOKEN = 'test-platform-token'

function makeSearchRow(
  overrides: Partial<CatalogSearchModelRow> & { key: string; name: string }
): CatalogSearchModelRow {
  const { key, name, ...rest } = overrides
  return {
    id: `aimod_${key}`,
    key,
    name,
    providerKey: 'anthropic',
    iconKey: 'organizations/anthropic',
    aliases: [],
    familyKey: 'claude-sonnet',
    familyRecord: { name: 'Claude Sonnet' },
    description: null,
    knowledgeCutoff: null,
    openWeights: false,
    lastUpdatedAt: NOW,
    upstreamModelId: `anthropic/${key}`,
    developerOrgKey: 'anthropic',
    developerName: 'Anthropic',
    lifecycle: 'active',
    recordClass: 'canonical',
    verificationStatus: 'verified',
    capabilities: { toolCall: true, reasoning: true, outputText: true },
    contextWindow: 200000,
    maxOutputTokens: 64000,
    releasedAt: 1760000000n,
    deprecatedAt: null,
    documentationUrl: null,
    sourceKey: 'models-dev',
    firstSeenAt: NOW,
    lastSeenAt: NOW,
    lastVerifiedAt: NOW,
    metadata: {
      reasoningOptions: [{ type: 'effort', values: ['low', 'medium', 'high'] }],
    },
    createdAt: NOW,
    updatedAt: NOW,
    familyPath: [
      { key: 'claude', name: 'Claude' },
      { key: 'claude-sonnet', name: 'Claude Sonnet' },
    ],
    matchedOn: 'key',
    matchRank: 2,
    usage30d: 0,
    installed: false,
    deprecated: false,
    ...rest,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  deliveryMod.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tnt_1' },
    error: null,
  })
  repository.searchCatalogModels.mockResolvedValue([])
})

afterEach(() => {
  setServiceAuthenticatorForTests(null)
})

describe('searchCatalog service', () => {
  it('parses trailing effort, forwards structured filters, and keeps models without that effort visible', async () => {
    repository.searchCatalogModels.mockResolvedValue([
      makeSearchRow({
        key: 'claude-sonnet-5-5',
        name: 'Claude Sonnet 5.5',
        metadata: {
          reasoningOptions: [
            { type: 'effort', values: ['low', 'medium', 'high'] },
          ],
        },
        usage30d: 42,
        installed: true,
        matchedOn: 'key',
        matchRank: 2,
      }),
      makeSearchRow({
        key: 'claude-sonnet-4',
        name: 'Claude Sonnet 4',
        metadata: null,
        usage30d: 0,
        installed: false,
        matchedOn: 'family',
        matchRank: 2,
      }),
    ])

    const result = await searchCatalog('org_1', {
      q: 'sonnet xhigh',
      developer: 'anthropic',
      family: 'claude',
      capability: ['tools', 'reasoning'],
      lifecycle: 'active',
      harness: 'claude-code',
      limit: 10,
    })

    expect(result.error).toBeNull()
    expect(repository.searchCatalogModels).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tnt_1',
        terms: ['sonnet'],
        normalized: 'sonnet',
        developer: 'anthropic',
        family: 'claude',
        capabilities: ['tools', 'reasoning'],
        lifecycle: 'active',
        harness: 'claude-code',
        limit: 10,
        cursor: null,
      })
    )

    expect(result.data).toMatchObject({
      object: 'list',
      has_more: false,
      effort: 'xhigh',
    })
    // Both models appear even though neither lists `xhigh`.
    expect(result.data?.data).toHaveLength(2)
    expect(result.data?.data[0]).toMatchObject({
      model: {
        key: 'claude-sonnet-5-5',
        familyKey: 'claude-sonnet',
        familyName: 'Claude Sonnet',
        developerName: 'Anthropic',
      },
      familyPath: [
        { key: 'claude', name: 'Claude' },
        { key: 'claude-sonnet', name: 'Claude Sonnet' },
      ],
      efforts: ['low', 'medium', 'high'],
      matchedOn: 'key',
      usage30d: 42,
      installed: true,
      deprecated: false,
    })
    expect(result.data?.data[1]?.efforts).toEqual([])
  })

  it('orders results by usage30d, installed, matchRank, releasedAt, with deprecated last', async () => {
    repository.searchCatalogModels.mockResolvedValue([
      makeSearchRow({
        key: 'deprecated-heavy',
        name: 'Deprecated Heavy',
        lifecycle: 'deprecated',
        deprecated: true,
        usage30d: 500,
        installed: true,
        matchRank: 0,
        releasedAt: 1780000000n,
      }),
      makeSearchRow({
        key: 'older-uninstalled',
        name: 'Older Uninstalled',
        usage30d: 0,
        installed: false,
        matchRank: 2,
        releasedAt: 1750000000n,
      }),
      makeSearchRow({
        key: 'newer-uninstalled',
        name: 'Newer Uninstalled',
        usage30d: 0,
        installed: false,
        matchRank: 2,
        releasedAt: 1770000000n,
      }),
      makeSearchRow({
        key: 'prefix-uninstalled',
        name: 'Prefix Uninstalled',
        usage30d: 0,
        installed: false,
        matchRank: 1,
        releasedAt: 1740000000n,
      }),
      makeSearchRow({
        key: 'exact-uninstalled',
        name: 'Exact Uninstalled',
        usage30d: 0,
        installed: false,
        matchRank: 0,
        releasedAt: 1730000000n,
      }),
      makeSearchRow({
        key: 'installed-zero-usage',
        name: 'Installed Zero Usage',
        usage30d: 0,
        installed: true,
        matchRank: 2,
      }),
      makeSearchRow({
        key: 'used-active',
        name: 'Used Active',
        usage30d: 12,
        installed: false,
        matchRank: 2,
      }),
    ])

    const result = await searchCatalog('org_1', { q: 'model' })
    expect(result.error).toBeNull()
    expect(result.data?.data.map((item) => item.model.key)).toEqual([
      'used-active',
      'installed-zero-usage',
      'exact-uninstalled',
      'prefix-uninstalled',
      'newer-uninstalled',
      'older-uninstalled',
      'deprecated-heavy',
    ])
  })

  it('encodes the sort tuple as an opaque base64 cursor and decodes it on the next page', async () => {
    repository.searchCatalogModels.mockResolvedValue([
      makeSearchRow({
        key: 'model-a',
        name: 'Model A',
        usage30d: 10,
        installed: true,
        matchRank: 0,
        releasedAt: 1770000000n,
      }),
      makeSearchRow({
        key: 'model-b',
        name: 'Model B',
        usage30d: 5,
        installed: false,
        matchRank: 1,
        releasedAt: 1760000000n,
      }),
    ])

    const page1 = await searchCatalog('org_1', { limit: 1 })
    expect(page1.error).toBeNull()
    expect(page1.data?.has_more).toBe(true)
    expect(page1.data?.data).toHaveLength(1)

    const cursor = page1.data?.next_cursor
    expect(typeof cursor).toBe('string')
    expect(cursor).not.toBe('aimod_model-a')
    expect(decodeCatalogSearchCursor(cursor!)).toEqual({
      deprecated: false,
      usage30d: 10,
      installed: true,
      matchRank: 0,
      releasedAt: 1770000000,
      key: 'model-a',
    })

    repository.searchCatalogModels.mockResolvedValueOnce([])
    const page2 = await searchCatalog('org_1', {
      limit: 1,
      starting_after: cursor!,
    })
    expect(page2.error).toBeNull()
    expect(repository.searchCatalogModels).toHaveBeenLastCalledWith(
      expect.objectContaining({
        cursor: {
          deprecated: false,
          usage30d: 10,
          installed: true,
          matchRank: 0,
          releasedAt: 1770000000,
          key: 'model-a',
        },
      })
    )
  })

  it('rejects a malformed starting_after cursor', async () => {
    const result = await searchCatalog('org_1', {
      starting_after: 'not-a-valid-cursor',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.param).toBe('starting_after')
    expect(repository.searchCatalogModels).not.toHaveBeenCalled()
  })
})

describe('GET /v1/organizations/:organizationId/delivery/ai-catalog/search route', () => {
  function buildApp() {
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        [PLATFORM_TOKEN]: fakePrincipal({
          scopes: ['projects.platform.manage'],
        }),
      })
    )
    const app = express()
    app.use('/v1/organizations/:organizationId', createAiCatalogRouter())
    app.use(errorHandler)
    return app
  }

  it('accepts repeatable capability query parameters and returns the search list', async () => {
    repository.searchCatalogModels.mockResolvedValue([
      makeSearchRow({
        key: 'claude-sonnet-5-5',
        name: 'Claude Sonnet 5.5',
        usage30d: 3,
      }),
    ])

    const res = await request(buildApp())
      .get('/v1/organizations/org_1/delivery/ai-catalog/search')
      .query({
        q: 'sonnet high',
        capability: ['tools', 'reasoning'],
        limit: '15',
      })
      .set('x-876-service-token', PLATFORM_TOKEN)

    expect(res.status).toBe(200)
    expect(res.body.error).toBeNull()
    expect(res.body.data).toMatchObject({
      object: 'list',
      has_more: false,
      effort: 'high',
    })
    expect(res.body.data.data[0].model.key).toBe('claude-sonnet-5-5')
  })

  it('returns 400 validation errors for invalid capability, limit, lifecycle, unknown param, or bad cursor', async () => {
    const app = buildApp()

    const badCap = await request(app)
      .get('/v1/organizations/org_1/delivery/ai-catalog/search')
      .query({ capability: 'coding' })
      .set('x-876-service-token', PLATFORM_TOKEN)
    expect(badCap.status).toBe(400)
    expect(badCap.body.error.code).toBe('projects/invalid-request')

    const badLimit = await request(app)
      .get('/v1/organizations/org_1/delivery/ai-catalog/search')
      .query({ limit: '51' })
      .set('x-876-service-token', PLATFORM_TOKEN)
    expect(badLimit.status).toBe(400)
    expect(badLimit.body.error.code).toBe('projects/invalid-request')

    const badLifecycle = await request(app)
      .get('/v1/organizations/org_1/delivery/ai-catalog/search')
      .query({ lifecycle: 'bogus' })
      .set('x-876-service-token', PLATFORM_TOKEN)
    expect(badLifecycle.status).toBe(400)
    expect(badLifecycle.body.error.code).toBe('projects/invalid-request')

    const extraParam = await request(app)
      .get('/v1/organizations/org_1/delivery/ai-catalog/search')
      .query({ unknownField: '1' })
      .set('x-876-service-token', PLATFORM_TOKEN)
    expect(extraParam.status).toBe(400)
    expect(extraParam.body.error.code).toBe('projects/invalid-request')

    const badCursor = await request(app)
      .get('/v1/organizations/org_1/delivery/ai-catalog/search')
      .query({ starting_after: '!!!bad!!!' })
      .set('x-876-service-token', PLATFORM_TOKEN)
    expect(badCursor.status).toBe(400)
    expect(badCursor.body.error.code).toBe('projects/invalid-request')
    expect(badCursor.body.error.param).toBe('starting_after')
  })
})
