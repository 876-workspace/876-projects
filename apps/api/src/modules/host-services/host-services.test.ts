import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../providers/core/service-auth/fake.js'
import { createApp } from '../../application.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import { providers, setProvidersForTest } from '../../providers/index.js'

beforeEach(() => {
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
  it('reports the deployed commit in health metadata', async () => {
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abc123')
    try {
      const response = await request(createApp()).get('/health')
      expect(response.body.data).toMatchObject({
        status: 'ok',
        commit: 'abc123',
      })
    } finally {
      vi.unstubAllEnvs()
    }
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
          .post('/v1/host/workspace/members/delete')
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

  it('keeps successful operations at 200 with an unchanged body', async () => {
    const body = { data: [{ id: 'member_1' }], error: null }
    const list = vi.fn().mockResolvedValue(body)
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
    expect(response.status).toBe(200)
    expect(response.body).toEqual(body)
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
