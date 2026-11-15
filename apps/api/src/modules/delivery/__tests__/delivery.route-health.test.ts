import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'

const { repository, shared } = vi.hoisted(() => ({
  repository: {
    retrieveExecution: vi.fn(),
    upsertRouteHealth: vi.fn(),
    clearBucketRouteSuspensions: vi.fn(),
    listRouteHealth: vi.fn(),
    findRouteHealthByScopeKey: vi.fn(),
    findOpenParentExecutionIds: vi.fn(),
    createExecutionNotice: vi.fn(),
  },
  shared: {
    resolveEnabledTenant: vi.fn(),
  },
}))

vi.mock('../delivery.repository.js', () => repository)
vi.mock('../delivery.service.js', () => shared)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))

import {
  listRouteHealth,
  upsertRouteHealth,
} from '../delivery.route-health-service.js'
import { createDeliveryRouter } from '../delivery.routes.js'

const base = '/v1/organizations/org_1/delivery'

function app() {
  const instance = express()
  instance.use(express.json())
  instance.use('/v1/organizations/:organizationId', createDeliveryRouter())
  instance.use(notFoundHandler)
  instance.use(errorHandler)
  return instance
}

function get(path: string) {
  return request(app())
    .get(base + path)
    .set('x-876-service-token', 'platform')
}

function post(path: string, body: object) {
  return request(app())
    .post(base + path)
    .set('x-876-service-token', 'platform')
    .send(body)
}

describe('delivery.route-health-service and HTTP routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    shared.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'tnt_1', organizationId: 'org_1' },
      error: null,
    })
    repository.retrieveExecution.mockResolvedValue({
      id: 'exec_1',
      tenantId: 'tnt_1',
      runId: 'run_1',
      status: 'running',
    })
    repository.findRouteHealthByScopeKey.mockResolvedValue(null)
    repository.clearBucketRouteSuspensions.mockResolvedValue(0)
    repository.findOpenParentExecutionIds.mockResolvedValue([])
    repository.createExecutionNotice.mockResolvedValue(null)
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      })
    )
  })

  afterEach(() => {
    setServiceAuthenticatorForTests(null)
  })

  describe('upsertRouteHealth service', () => {
    it('persists a bucket suspension with a shared scope and no per-attempt parent notice', async () => {
      repository.upsertRouteHealth.mockImplementationOnce(async (params) => params)
      const result = await upsertRouteHealth('org_1', {
        harnessKey: 'agy', accountRef: 'ref_agy2', model: null, bucket: 'claude',
        status: 'suspended', reason: 'quota', resetAt: 1700086400,
        observedByExecutionId: 'exec_1',
      }, null, 1700000000)
      expect(result.error).toBeNull()
      expect(result.data).toMatchObject({ scopeKey: 'agy|ref_agy2|*|claude', accountRef: 'ref_agy2', bucket: 'claude', model: null })
      expect(repository.findOpenParentExecutionIds).not.toHaveBeenCalled()
      expect(repository.createExecutionNotice).not.toHaveBeenCalled()
    })

    it('stores account-wide auth without a reset even if the caller supplies one', async () => {
      repository.upsertRouteHealth.mockImplementationOnce(async (params) => params)
      const result = await upsertRouteHealth('org_1', {
        harnessKey: 'agy', accountRef: 'ref_agy2', model: null, bucket: null,
        status: 'suspended', reason: 'auth', resetAt: 1700086400,
      }, null, 1700000000)
      expect(result.error).toBeNull()
      expect(result.data).toMatchObject({ scopeKey: 'agy|ref_agy2|*', accountRef: 'ref_agy2', model: null, bucket: null, resetAt: null })
    })

    it('upserts by canonical scopeKey, redacts secrets, and caps detail to 300 chars', async () => {
      repository.upsertRouteHealth.mockImplementationOnce(async (params) => ({
        ...params,
        createdAt: 1700000000n,
        updatedAt: 1700000000n,
      }))

      const longSecret =
        'Quota exhausted with Authorization: Bearer sk-1234567890abcdef1234567890abcdef and ' +
        'extra padding '.repeat(25)

      const res = await upsertRouteHealth('org_1', {
        harnessKey: 'claude-code',
        accountRef: 'ref_default',
        model: 'claude-sonnet-4-6',
        status: 'suspended',
        reason: 'quota',
        resetAt: 1700086400,
        detail: longSecret,
        observedByExecutionId: 'exec_1',
      })

      expect(res.error).toBeNull()
      expect(res.data).toMatchObject({
        scopeKey: 'claude-code|ref_default|claude-sonnet-4-6',
        harnessKey: 'claude-code',
        accountRef: 'ref_default',
        model: 'claude-sonnet-4-6',
        status: 'suspended',
        reason: 'quota',
        resetAt: 1700086400,
        observedByExecutionId: 'exec_1',
      })
      expect(res.data?.detail).toBeDefined()
      expect(res.data?.detail?.length).toBeLessThanOrEqual(300)
      expect(res.data?.detail).not.toContain('sk-1234567890abcdef')
      expect(res.data?.detail).toContain('[redacted]')
    })

    it('clears resetAt when status is healthy and clears bucket suspensions keyed by accountRef', async () => {
      repository.upsertRouteHealth.mockImplementationOnce(async (params) => ({
        ...params,
        createdAt: 1700000000n,
        updatedAt: 1700000100n,
      }))

      const res = await upsertRouteHealth('org_1', {
        harnessKey: 'codex',
        model: 'gpt-5.4',
        status: 'healthy',
        resetAt: 1700086400,
      })

      expect(res.error).toBeNull()
      expect(res.data).toMatchObject({
        scopeKey: 'codex|*|gpt-5.4',
        harnessKey: 'codex',
        accountRef: null,
        model: 'gpt-5.4',
        status: 'healthy',
        reason: null,
        resetAt: null,
      })
      expect(repository.clearBucketRouteSuspensions).not.toHaveBeenCalled()

      repository.upsertRouteHealth.mockImplementationOnce(async (params) => params)
      const bucketClear = await upsertRouteHealth(
        'org_1',
        {
          harnessKey: 'claude-code',
          accountRef: 'ref_1',
          model: null,
          bucket: 'claude',
          status: 'healthy',
        },
        null,
        1700000500
      )
      expect(bucketClear.error).toBeNull()
      expect(repository.clearBucketRouteSuspensions).toHaveBeenCalledWith({
        tenantId: 'tnt_1',
        harnessKey: 'claude-code',
        accountRef: 'ref_1',
        bucket: 'claude',
        now: 1700000500n,
        excludeScopeKey: 'claude-code|ref_1|*|claude',
      })
    })

    it('rejects callerPrincipal when observedByExecutionId does not match caller executionId', async () => {
      const res = await upsertRouteHealth(
        'org_1',
        {
          harnessKey: 'codex',
          status: 'suspended',
          reason: 'auth',
          observedByExecutionId: 'exec_other',
        },
        {
          executionId: 'exec_caller',
          runId: 'run_1',
          role: 'orchestrator',
        }
      )

      expect(res.error?.code).toBe('projects/forbidden')
      expect(repository.upsertRouteHealth).not.toHaveBeenCalled()
    })
  })

  describe('listRouteHealth service', () => {
    it('passes active and harness filters to repository and serializes rows', async () => {
      repository.listRouteHealth.mockResolvedValueOnce([
        {
          id: 'arth_1',
          tenantId: 'tnt_1',
          scopeKey: 'claude-code|*|*',
          harnessKey: 'claude-code',
          accountRef: null,
          model: null,
          bucket: null,
          status: 'suspended',
          reason: 'quota',
          resetAt: 1700086400n,
          detail: 'Rate limit reached',
          observedAt: 1700000000n,
          observedByExecutionId: 'exec_1',
          createdAt: 1700000000n,
          updatedAt: 1700000000n,
        },
      ])

      const res = await listRouteHealth('org_1', {
        active: true,
        harness: 'claude-code',
      })

      expect(res.error).toBeNull()
      expect(res.data).toHaveLength(1)
      expect(res.data?.[0]).toEqual({
        id: 'arth_1',
        tenantId: 'tnt_1',
        scopeKey: 'claude-code|*|*',
        harnessKey: 'claude-code',
        accountRef: null,
        model: null,
        bucket: null,
        status: 'suspended',
        reason: 'quota',
        resetAt: 1700086400,
        detail: 'Rate limit reached',
        observedAt: 1700000000,
        observedByExecutionId: 'exec_1',
        createdAt: 1700000000,
        updatedAt: 1700000000,
      })
      expect(repository.listRouteHealth).toHaveBeenCalledWith(
        'tnt_1',
        expect.objectContaining({
          active: true,
          harnessKey: 'claude-code',
        })
      )
    })
  })

  describe('HTTP endpoints', () => {
    it('POST /delivery/route-health upserts route health and returns 200', async () => {
      repository.upsertRouteHealth.mockImplementationOnce(async (params) => ({
        ...params,
        createdAt: 1700000000n,
        updatedAt: 1700000000n,
      }))

      const res = await post('/route-health', {
        harnessKey: 'gemini',
        model: 'gemini-2.5-pro',
        status: 'suspended',
        reason: 'invalid-model',
        detail: 'Model not available in region',
      })

      expect(res.status).toBe(200)
      expect(res.body.error).toBeNull()
      expect(res.body.data).toMatchObject({
        scopeKey: 'gemini|*|gemini-2.5-pro',
        harnessKey: 'gemini',
        accountRef: null,
        model: 'gemini-2.5-pro',
        status: 'suspended',
        reason: 'invalid-model',
      })
    })

    it('POST /delivery/route-health returns 400 when reason is missing for suspended status', async () => {
      const res = await post('/route-health', {
        harnessKey: 'gemini',
        status: 'suspended',
      })

      expect(res.status).toBe(400)
      expect(repository.upsertRouteHealth).not.toHaveBeenCalled()
    })

    it('removes the separate route health read', async () => {
      expect((await get('/route-health')).status).toBe(404)
    })
  })
})
