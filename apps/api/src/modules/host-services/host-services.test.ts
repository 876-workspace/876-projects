import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'
import { createApp } from '../../application.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import { clearSharedCacheMemory } from '../../http/shared-cache.js'
import { providers, setProvidersForTest } from '../../providers/index.js'

beforeEach(() => {
  clearSharedCacheMemory()
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      host: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      unrelated: fakePrincipal({ scopes: ['projects.capture.write'] }),
    })
  )
})
afterEach(() => {
  setServiceAuthenticatorForTests(null)
  setProvidersForTest()
})

describe('host service routes on the assembled Projects API', () => {
  it('advertises standalone drafts and gates unsupported billing projection calls', async () => {
    const createSessionClient = vi.fn(providers.billing.createSessionClient)
    setProvidersForTest({
      billing: { ...providers.billing, createSessionClient },
    })
    const app = createApp()
    const capabilities = await request(app)
      .post('/v1/host/billing/capabilities')
      .set('x-876-service-token', 'host')
      .send([])
    expect(capabilities.status).toBe(200)
    expect(capabilities.body.data).toEqual({
      projections: false,
      externalBilling: false,
      projectInvoiceDrafts: true,
    })
    const projection = await request(app)
      .post('/v1/host/billing/projects/list')
      .set('x-876-service-token', 'host')
      .send([null])
    expect(projection.status).toBe(503)
    expect(projection.body.error.code).toBe('billing/local-unavailable')
    expect(createSessionClient).not.toHaveBeenCalled()
  })
  it('requires the Projects service scope and keeps unknown operations at 404', async () => {
    const app = createApp()
    expect(
      (
        await request(app)
          .post('/v1/host/workspace/members/list')
          .send(['org_1'])
      ).status
    ).toBe(401)
    expect(
      (
        await request(app)
          .post('/v1/host/workspace/members/list')
          .set('x-876-service-token', 'unrelated')
          .send(['org_1'])
      ).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .post('/v1/host/workspace/members/nonexistent')
          .send(['org_1'])
      ).status
    ).toBe(404)
  })

  it('forwards the original session and organization without replacing user authority', async () => {
    const list = vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'organization/forbidden', message: 'Access denied.' },
    })
    const factory = vi.fn().mockReturnValue({ members: { list } })
    setProvidersForTest({
      identity: { ...providers.identity, createHostWorkspaceClient: factory },
    })
    const response = await request(createApp())
      .post('/v1/host/workspace/members/list')
      .set('x-876-service-token', 'host')
      .set('x-projects-user-token', 'user-session')
      .set('x-request-id', 'request-1')
      .send(['org_1'])
    expect(factory).toHaveBeenCalledWith('user-session', 'request-1')
    expect(list).toHaveBeenCalledWith('org_1')
    expect(response.body).toEqual({
      data: null,
      error: { code: 'organization/forbidden', message: 'Access denied.' },
    })
  })

  it.each([
    ['auth/forbidden', 403],
    ['api-key/boundary-denied', 403],
    ['organization/not-found', 404],
    ['service-auth/credential-rejected', 401],
  ])('answers operation error %s with HTTP %i', async (code, status) => {
    const list = vi
      .fn()
      .mockResolvedValue({ data: null, error: { code, message: 'Denied.' } })
    setProvidersForTest({
      identity: {
        ...providers.identity,
        createHostWorkspaceClient: vi
          .fn()
          .mockReturnValue({ members: { list } }),
      },
    })
    const response = await request(createApp())
      .post('/v1/host/workspace/members/list')
      .set('x-876-service-token', 'host')
      .send(['org_1'])
    expect(response.status).toBe(status)
    expect(response.body.data).toBeNull()
    expect(response.body.error).toMatchObject({ code, message: 'Denied.' })
  })

  it('reuses a successful members list per session and never across sessions', async () => {
    const list = vi.fn().mockResolvedValue({ data: [{ id: 'm' }], error: null })
    setProvidersForTest({
      identity: {
        ...providers.identity,
        createHostWorkspaceClient: vi
          .fn()
          .mockReturnValue({ members: { list } }),
      },
    })
    const call = (token: string) =>
      request(createApp())
        .post('/v1/host/workspace/members/list')
        .set('x-876-service-token', 'host')
        .set('x-projects-user-token', token)
        .set('x-projects-organization-id', 'org_1')
        .send(['org_1'])
    await call('session-a')
    await call('session-a')
    expect(list).toHaveBeenCalledTimes(1)
    await call('session-b')
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('rejects invalid input before invoking the provider', async () => {
    const factory = vi.fn()
    setProvidersForTest({ storage: { createClient: factory } })
    const response = await request(createApp())
      .post('/v1/host/storage/uploads/create')
      .set('x-876-service-token', 'host')
      .send([{ route_key: 'projects.attachment', size_bytes: 'not-a-number' }])
    expect(response.status).toBe(400)
    expect(factory).not.toHaveBeenCalled()
  })

  it('limits token bootstrap to the Projects audience and presents the caller key', async () => {
    const exchange = vi.fn().mockResolvedValue({
      status: 401,
      payload: {
        data: null,
        error: {
          code: 'service-auth/credential-rejected',
          message: 'Service credential rejected.',
        },
      },
    })
    setProvidersForTest({
      identity: {
        ...providers.identity,
        exchangeProjectsServiceToken: exchange,
      },
    })
    const app = createApp()
    expect(
      (
        await request(app)
          .post('/service-tokens')
          .set('x-876-api-key', 'caller-key')
          .send({ audience: 'billing' })
      ).status
    ).toBe(400)
    expect(exchange).not.toHaveBeenCalled()
    expect(
      (
        await request(app)
          .post('/service-tokens')
          .set('x-876-api-key', 'caller-key')
          .send({ audience: 'projects' })
      ).status
    ).toBe(401)
    expect(exchange).toHaveBeenCalledWith('caller-key', {
      audience: 'projects',
    })
  })
})
