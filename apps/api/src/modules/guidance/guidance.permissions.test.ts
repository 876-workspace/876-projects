import { afterEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { createApp } from '../../application.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../providers/core/service-auth/fake.js'
import * as service from './guidance.service.js'

const release = { action: 'retire', revisionId: null, expectedRevisionId: null }
const as = (
  operator?: { userId: string; displayName?: string; permissions: string[] },
  scopes: string[] = ['projects.platform.manage']
) =>
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      token: {
        ...fakePrincipal({ scopes }),
        operator: operator
          ? {
              userId: operator.userId,
              displayName: operator.displayName ?? null,
              permissions: new Set(operator.permissions),
            }
          : null,
      },
    })
  )

describe('guidance publication permissions', () => {
  afterEach(() => vi.restoreAllMocks())

  it('serves cacheable guidance version metadata for polling clients', async () => {
    as(undefined, ['projects.platform.manage'])
    vi.spyOn(service, 'version').mockResolvedValue({
      object: 'guidance-version',
      channel: 'stable',
      version: 7,
    })
    const res = await request(createApp())
      .get('/v1/organizations/org_1/guidance/version?channel=stable')
      .set('x-876-service-token', 'token')
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('private, max-age=5')
    expect(res.body.data).toEqual({
      object: 'guidance-version',
      channel: 'stable',
      version: 7,
    })
  })

  it('allows admin reads with guidance.read and refuses operators without it when platform scope is absent', async () => {
    as({ userId: 'u_read', permissions: ['guidance.read'] }, ['guidance.read'])
    vi.spyOn(service, 'list').mockResolvedValue([])
    const allowed = await request(createApp())
      .get('/v1/organizations/org_1/guidance-admin')
      .set('x-876-service-token', 'token')
    expect(allowed.status).toBe(200)

    as({ userId: 'u_none', permissions: [] }, ['guidance.read'])
    const denied = await request(createApp())
      .get('/v1/organizations/org_1/guidance-admin')
      .set('x-876-service-token', 'token')
    expect(denied.status).toBe(403)
  })

  it('requires guidance.draft for creating artifacts and drafting revisions', async () => {
    as({ userId: 'u_read', permissions: ['guidance.read'] })
    const createSpy = vi.spyOn(service, 'create')
    const draftSpy = vi.spyOn(service, 'draft')

    const deniedCreate = await request(createApp())
      .post('/v1/organizations/org_1/guidance-admin')
      .set('x-876-service-token', 'token')
      .send({ slug: 'x', name: 'X', description: '', kind: 'rule' })
    expect(deniedCreate.status).toBe(403)
    expect(createSpy).not.toHaveBeenCalled()

    const deniedDraft = await request(createApp())
      .post('/v1/organizations/org_1/guidance-admin/x/revisions')
      .set('x-876-service-token', 'token')
      .send({ bodyMarkdown: '# X', changeSummary: 'init' })
    expect(deniedDraft.status).toBe(403)
    expect(draftSpy).not.toHaveBeenCalled()
  })

  it('refuses publishing for an operator without guidance.publish', async () => {
    as({ userId: 'u1', permissions: ['guidance.draft'] }, ['guidance.publish'])
    const spy = vi.spyOn(service, 'release')
    const res = await request(createApp())
      .post('/v1/organizations/org_1/guidance-admin/x/releases')
      .set('x-876-service-token', 'token')
      .send(release)
    expect(res.status).toBe(403)
    expect(spy).not.toHaveBeenCalled()
  })

  it('refuses a release when only the operator, not the service, holds guidance.publish', async () => {
    as({ userId: 'u3', permissions: ['guidance.publish'] })
    const spy = vi.spyOn(service, 'release')
    const res = await request(createApp())
      .post('/v1/organizations/org_1/guidance-admin/x/releases')
      .set('x-876-service-token', 'token')
      .send(release)
    expect(res.status).toBe(403)
    expect(spy).not.toHaveBeenCalled()
  })

  it('refuses a release when the operator claim carries no permissions', async () => {
    as({ userId: 'u4', permissions: [] }, ['guidance.publish'])
    const spy = vi.spyOn(service, 'release')
    const res = await request(createApp())
      .post('/v1/organizations/org_1/guidance-admin/x/releases')
      .set('x-876-service-token', 'token')
      .send(release)
    expect(res.status).toBe(403)
    expect(spy).not.toHaveBeenCalled()
  })

  it('refuses writes when the token carries no verified operator, ignoring headers', async () => {
    as()
    const res = await request(createApp())
      .post('/v1/organizations/org_1/guidance-admin/x/releases')
      .set('x-876-service-token', 'token')
      .set('x-projects-actor-user-id', 'user_spoofed')
      .send(release)
    expect(res.status).toBe(403)
  })

  it('attributes a publish to the service app and the verified operator', async () => {
    as(
      {
        userId: 'u2',
        displayName: 'Operator Two',
        permissions: ['guidance.publish'],
      },
      ['guidance.publish']
    )
    const spy = vi
      .spyOn(service, 'release')
      .mockResolvedValue({ data: {} } as never)
    await request(createApp())
      .post('/v1/organizations/org_1/guidance-admin/x/releases')
      .set('x-876-service-token', 'token')
      .set('x-projects-actor-user-id', 'user_spoofed')
      .send(release)
    expect(spy.mock.calls[0]![4]).toMatchObject({
      actorId: 'app_test_console',
      serviceAppId: 'app_test_console',
      operatorId: 'u2',
      operatorName: 'Operator Two',
    })
  })
})
