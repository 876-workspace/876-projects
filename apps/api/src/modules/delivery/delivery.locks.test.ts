import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler, notFoundHandler } from '../../http/error-handler.js'
import { createFakeServiceAuthenticator, fakePrincipal } from '../../test/fake-service-auth.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'

const mocks = vi.hoisted(() => ({
  repository: { acquire: vi.fn(), renew: vi.fn(), release: vi.fn(), list: vi.fn() },
  shared: { resolveEnabledTenant: vi.fn() },
  retrieveExecution: vi.fn(),
  entitlements: vi.fn(),
  effective: vi.fn(),
}))
vi.mock('./delivery.locks-repository.js', () => ({ ...mocks.repository, RELEASE_LOCK_PREFIX: 'release:repo:' }))
vi.mock('./delivery.repository.js', () => ({ retrieveExecution: mocks.retrieveExecution }))
vi.mock('./delivery.service.js', () => mocks.shared)
vi.mock('../../platform/module-entitlements.js', () => ({ resolveModuleEntitlements: mocks.entitlements }))
vi.mock('../module-state/index.js', () => ({ effectiveModules: mocks.effective }))

import { createOperationLocksRouter } from './delivery.locks-routes.js'
import { changeLock } from './delivery.locks-service.js'

const input = { scope: 'deploy:projects', holderExecutionId: 'exec_orchestrator', machineId: 'agents', ttlSeconds: 90 }
function row() { return { ...input, fencingToken: 12n, expiresAt: 1800000090n } }
const base = '/v1/organizations/org_one/delivery/operation-locks'
function app() {
  const server = express()
  server.use(express.json())
  server.use('/v1/organizations/:organizationId', createOperationLocksRouter())
  server.use(notFoundHandler)
  server.use(errorHandler)
  return server
}
function post(action: string, body: object, token = 'platform') {
  return request(app()).post(`${base}/${action}`).set('x-876-service-token', token).send(body)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.shared.resolveEnabledTenant.mockResolvedValue({ data: { id: 'tenant_one' }, error: null })
  mocks.retrieveExecution.mockResolvedValue({ id: 'exec_orchestrator', status: 'running' })
  mocks.repository.acquire.mockResolvedValue(row())
  mocks.repository.renew.mockResolvedValue(row())
  mocks.repository.release.mockResolvedValue(true)
  mocks.repository.list.mockResolvedValue([row()])
  mocks.entitlements.mockResolvedValue(['delivery'])
  mocks.effective.mockResolvedValue({ data: ['delivery'], error: null })
  setServiceAuthenticatorForTests(createFakeServiceAuthenticator({
    platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    wrongOrg: fakePrincipal({ scopes: ['projects.platform.manage'], organizationId: 'org_other' }),
    browser: fakePrincipal({ scopes: ['projects.read'] }),
  }))
})
afterEach(() => { setServiceAuthenticatorForTests(null) })

describe('operation lock HTTP and service', () => {
  it('acquires and serializes a lock without leaking bigint or internal fields', async () => {
    const response = await post('acquire', input)
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ data: { object: 'operation-lock', scope: input.scope,
      holderExecutionId: input.holderExecutionId, machineId: 'agents', fencingToken: '12', expiresAt: 1800000090 }, error: null })
    expect(mocks.repository.acquire).toHaveBeenCalledWith('tenant_one', input)
    expect(mocks.retrieveExecution).toHaveBeenCalledWith('tenant_one', 'exec_orchestrator')
  })
  it('returns a registered conflict when another holder owns the scope', async () => {
    mocks.repository.acquire.mockResolvedValue(null)
    const response = await post('acquire', input)
    expect(response.status).toBe(409)
    expect(response.body.error).toEqual({ code: 'projects/operation-lock-held', message: 'This operation scope is already locked.' })
    expect(response.body.error).not.toHaveProperty('httpStatus')
  })
  it.each(['renew', 'release'])('rejects stale %s fencing tokens', async (action) => {
    mocks.repository.renew.mockResolvedValue(null)
    mocks.repository.release.mockResolvedValue(false)
    const response = await post(action, { ...input, fencingToken: '11' })
    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('projects/operation-lock-lost')
  })
  it('releases the lease and lists only the resolved tenant', async () => {
    expect((await post('release', { ...input, fencingToken: '12' })).body).toEqual({ data: { released: true }, error: null })
    expect(mocks.repository.release).toHaveBeenCalledWith('tenant_one', { ...input, fencingToken: '12' })
    const response = await request(app()).get(base).set('x-876-service-token', 'platform')
    expect(response.status).toBe(200)
    expect(response.body.data).toHaveLength(1)
    expect(mocks.repository.list).toHaveBeenCalledWith('tenant_one')
  })
  it.each([
    { ...input, machineId: '' }, { ...input, scope: '' }, { ...input, ttlSeconds: 1 },
    { ...input, ttlSeconds: 3601 }, { ...input, unexpected: true },
  ])('validates the request %j', async (body) => {
    expect((await post('acquire', body)).status).toBe(400)
    expect(mocks.repository.acquire).not.toHaveBeenCalled()
  })
  it.each(['missing', 'wrongOrg', 'browser'])('refuses unauthorized credential %s', async (token) => {
    expect((await post('acquire', input, token)).status).toBeGreaterThanOrEqual(400)
    expect(mocks.repository.acquire).not.toHaveBeenCalled()
  })
  it('refuses disabled modules', async () => {
    mocks.effective.mockResolvedValue({ data: [], error: null })
    expect((await post('acquire', input)).status).toBe(403)
    expect(mocks.repository.acquire).not.toHaveBeenCalled()
  })
  it('refuses a missing or foreign execution and terminal execution', async () => {
    mocks.retrieveExecution.mockResolvedValueOnce(null)
    expect((await post('acquire', input)).status).toBe(404)
    mocks.retrieveExecution.mockResolvedValueOnce({ status: 'killed' })
    expect((await post('acquire', input)).status).toBe(409)
    expect(mocks.repository.acquire).not.toHaveBeenCalled()
  })
  it.each(['acquire', 'renew', 'release'])('blocks the reserved repository release scope on generic %s', async (action) => {
    expect((await post(action, { ...input, scope: 'release:repo:repo_1',
      ...(action === 'acquire' ? {} : { fencingToken: '1' }) })).status).toBe(403)
    expect(mocks.shared.resolveEnabledTenant).not.toHaveBeenCalled()
  })
  it('rejects a delegated actor asserting a different holder before database access', async () => {
    const result = await changeLock('org_one', 'acquire', input, 'exec_someone_else')
    expect(result.error?.code).toBe('projects/forbidden')
    expect(mocks.shared.resolveEnabledTenant).not.toHaveBeenCalled()
    expect(mocks.repository.acquire).not.toHaveBeenCalled()
  })
})
