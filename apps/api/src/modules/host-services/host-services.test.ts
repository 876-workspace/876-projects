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

  it('forwards workspace member mutations and invite operations to the identity provider', async () => {
    const update = vi.fn().mockResolvedValue({
      data: { object: 'organization_member', id: 'mem_2', role: 'admin' },
      error: null,
    })
    const remove = vi.fn().mockResolvedValue({
      data: { object: 'organization_member', id: 'mem_2', deleted: true },
      error: null,
    })
    const invitesList = vi.fn().mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        url: '/organizations/org_1/invites',
      },
      error: null,
    })
    const invitesCreate = vi.fn().mockResolvedValue({
      data: {
        object: 'invite_token',
        id: 'inv_1',
        organization_id: 'org_1',
        email: 'new@example.com',
        role: 'member',
        token: 'tok_secret',
        url: 'https://enterprise.876.test/invite/tok_secret',
        status: 'pending',
        expires_at: 1_700_600_000,
        source_app_id: 'app_projects',
        created_at: 1_700_000_000,
      },
      error: null,
    })
    const invitesRevoke = vi.fn().mockResolvedValue({
      data: {
        object: 'invite_token',
        id: 'inv_1',
        organization_id: 'org_1',
        email: 'new@example.com',
        role: 'member',
        status: 'revoked',
        expires_at: 1_700_600_000,
        source_app_id: 'app_projects',
        created_at: 1_700_000_000,
      },
      error: null,
    })
    const factory = vi.fn().mockReturnValue({
      members: { update, delete: remove },
      invites: {
        list: invitesList,
        create: invitesCreate,
        revoke: invitesRevoke,
      },
    })
    setProvidersForTest({
      identity: { ...providers.identity, createHostWorkspaceClient: factory },
    })
    const app = createApp()

    const updateRes = await request(app)
      .post('/v1/host/workspace/members/update')
      .set('x-876-service-token', 'host')
      .set('x-projects-user-token', 'user-session')
      .send(['org_1', 'mem_2', { role: 'admin' }])
    expect(updateRes.status).toBe(200)
    expect(update).toHaveBeenCalledWith('org_1', 'mem_2', { role: 'admin' })

    const deleteRes = await request(app)
      .post('/v1/host/workspace/members/delete')
      .set('x-876-service-token', 'host')
      .set('x-projects-user-token', 'user-session')
      .send(['org_1', 'mem_2'])
    expect(deleteRes.status).toBe(200)
    expect(remove).toHaveBeenCalledWith('org_1', 'mem_2')

    const listRes = await request(app)
      .post('/v1/host/workspace/invites/list')
      .set('x-876-service-token', 'host')
      .set('x-projects-user-token', 'user-session')
      .send(['org_1'])
    expect(listRes.status).toBe(200)
    expect(invitesList).toHaveBeenCalledWith('org_1')

    const createRes = await request(app)
      .post('/v1/host/workspace/invites/create')
      .set('x-876-service-token', 'host')
      .set('x-projects-user-token', 'user-session')
      .send([
        'org_1',
        {
          email: 'new@example.com',
          role: 'member',
          source_app_slug: '876-projects',
        },
      ])
    expect(createRes.status).toBe(200)
    expect(invitesCreate).toHaveBeenCalledWith('org_1', {
      email: 'new@example.com',
      role: 'member',
      source_app_slug: '876-projects',
    })

    const revokeRes = await request(app)
      .post('/v1/host/workspace/invites/revoke')
      .set('x-876-service-token', 'host')
      .set('x-projects-user-token', 'user-session')
      .send(['org_1', 'inv_1'])
    expect(revokeRes.status).toBe(200)
    expect(invitesRevoke).toHaveBeenCalledWith('org_1', 'inv_1')

    const linkRes = await request(app)
      .post('/v1/host/workspace/invites/link')
      .set('x-876-service-token', 'host')
      .set('x-projects-user-token', 'user-session')
      .send(['org_1', 'inv_1'])
    expect(linkRes.body.error?.code).toBe('invite/link-unavailable')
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
