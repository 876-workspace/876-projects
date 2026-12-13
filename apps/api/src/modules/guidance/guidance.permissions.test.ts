import { afterEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { createApp } from '../../application.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'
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

  it('allows reading published revision by id with guidance.read and refuses operators without it', async () => {
    as({ userId: 'u_read', permissions: ['guidance.read'] }, ['guidance.read'])
    vi.spyOn(service, 'retrieveRevision').mockResolvedValue({
      artifact: { slug: 'test' } as never,
      revision: { id: 'r1', bodyMarkdown: '# Test' } as never,
    })
    const allowed = await request(createApp())
      .get('/v1/organizations/org_1/guidance-admin/revisions/r1')
      .set('x-876-service-token', 'token')
    expect(allowed.status).toBe(200)

    as({ userId: 'u_none', permissions: [] }, ['guidance.read'])
    const denied = await request(createApp())
      .get('/v1/organizations/org_1/guidance-admin/revisions/r1')
      .set('x-876-service-token', 'token')
    expect(denied.status).toBe(403)
  })

  it('operator-authorized model preview returns identity + warning; unauthorized caller refused', async () => {
    as({ userId: 'u_preview', permissions: ['guidance.read'] }, [
      'guidance.read',
    ])
    vi.spyOn(service, 'resolve').mockResolvedValue({
      model: {
        requested: 'unknown-model-x',
        modelKey: null,
        modelFamily: null,
        modelDeveloper: null,
        resolved: false,
      },
      warnings: [
        {
          code: 'MODEL_UNRESOLVED',
          message:
            'Model unknown-model-x is not in the AI catalog, so no model guidance applies to it. Check the model id with eight76 catalog models.',
        },
      ],
      required: [],
      recommended: [],
      optional: [],
      coreVersion: 1,
      repoContract: 'current',
      harnessUnknown: false,
      stale: false,
      guidanceDegraded: false,
      resolutionVersion: '1',
      version: 1,
      preferences: [],
      targets: [],
      compliance: { tasks: 'unknown', evidence: 'unknown' },
    } as never)

    const allowed = await request(createApp())
      .post('/v1/organizations/org_1/guidance/resolve')
      .set('x-876-service-token', 'token')
      .send({ model: 'unknown-model-x', repoContract: 'current' })
    expect(allowed.status).toBe(200)
    expect(allowed.body.data.model).toEqual({
      requested: 'unknown-model-x',
      modelKey: null,
      modelFamily: null,
      modelDeveloper: null,
      resolved: false,
    })
    expect(allowed.body.data.warnings).toEqual([
      {
        code: 'MODEL_UNRESOLVED',
        message:
          'Model unknown-model-x is not in the AI catalog, so no model guidance applies to it. Check the model id with eight76 catalog models.',
      },
    ])

    // Unauthorized operator without guidance.read is refused
    as({ userId: 'u_no_read', permissions: [] }, ['guidance.read'])
    const denied = await request(createApp())
      .post('/v1/organizations/org_1/guidance/resolve')
      .set('x-876-service-token', 'token')
      .send({ model: 'unknown-model-x' })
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

  it('requires guidance.draft for promote and PATCH applicability', async () => {
    const app = createApp()
    const promoteSpy = vi
      .spyOn(service, 'promote')
      .mockResolvedValue({
        artifact: { id: 'gdnc_2' },
        revision: { id: 'rev_2' },
      } as never)
    const patchSpy = vi
      .spyOn(service, 'patchApplicability')
      .mockResolvedValue({
        drift: false,
        revision: { id: 'rev_3' },
      } as never)

    as({ userId: 'u_read', permissions: ['guidance.read'] }, ['guidance.draft'])
    const deniedPromoteOp = await request(app)
      .post('/v1/organizations/org_1/guidance/gdnc_1/promote')
      .set('x-876-service-token', 'token')
      .send({})
    expect(deniedPromoteOp.status).toBe(403)
    expect(promoteSpy).not.toHaveBeenCalled()

    const deniedPatchOp = await request(app)
      .patch('/v1/organizations/org_1/guidance/gdnc_1/applicability')
      .set('x-876-service-token', 'token')
      .send({ projects: ['prj_1'] })
    expect(deniedPatchOp.status).toBe(403)
    expect(patchSpy).not.toHaveBeenCalled()

    // Service token also requires guidance.draft or projects.platform.manage
    as({ userId: 'u_draft', permissions: ['guidance.draft'] }, [
      'guidance.read',
    ])
    const deniedPromoteScope = await request(app)
      .post('/v1/organizations/org_1/guidance/gdnc_1/promote')
      .set('x-876-service-token', 'token')
      .send({})
    expect(deniedPromoteScope.status).toBe(403)
    expect(promoteSpy).not.toHaveBeenCalled()

    as({ userId: 'u_draft', permissions: ['guidance.draft'] }, [
      'guidance.draft',
    ])
    const allowedPromote = await request(app)
      .post('/v1/organizations/org_1/guidance/gdnc_1/promote')
      .set('x-876-service-token', 'token')
      .send({})
    expect(allowedPromote.status).toBe(201)
    expect(promoteSpy).toHaveBeenCalledWith(
      'org_1',
      'gdnc_1',
      expect.objectContaining({ operatorId: 'u_draft' })
    )

    promoteSpy.mockResolvedValueOnce({
      code: 'projects/guidance-slug-taken',
      httpStatus: 409,
      message:
        'A shared rule named .agents/rules/ts already exists. Open it and add this Project to it instead.',
    } as never)
    const takenPromote = await request(app)
      .post('/v1/organizations/org_1/guidance/gdnc_1/promote')
      .set('x-876-service-token', 'token')
      .send({})
    expect(takenPromote.status).toBe(409)

    const allowedPatch = await request(app)
      .patch('/v1/organizations/org_1/guidance/gdnc_1/applicability')
      .set('x-876-service-token', 'token')
      .send({ projects: ['prj_1'], changeSummary: 'Assign prj_1' })
    expect(allowedPatch.status).toBe(200)
    expect(patchSpy).toHaveBeenCalledWith(
      'org_1',
      'gdnc_1',
      { projects: ['prj_1'], changeSummary: 'Assign prj_1' },
      expect.objectContaining({ operatorId: 'u_draft' })
    )
  })

  it('lets a machine credential with guidance.draft propose a draft but not publish', async () => {
    as(undefined, ['guidance.draft'])
    const proposeSpy = vi
      .spyOn(service, 'proposeUpstream')
      .mockResolvedValue({ artifact: {}, revision: {} } as never)
    const app = createApp()
    const proposed = await request(app)
      .post('/v1/organizations/org_1/guidance/gdnc_1/proposals')
      .set('x-876-service-token', 'token')
      .send({ body: '# Rule' })
    expect(proposed.status).toBe(201)
    expect(proposeSpy).toHaveBeenCalledWith(
      'org_1',
      'gdnc_1',
      expect.anything(),
      expect.objectContaining({ operatorId: null })
    )

    const published = await request(app)
      .post('/v1/organizations/org_1/guidance-admin/some-rule/releases')
      .set('x-876-service-token', 'token')
      .send(release)
    expect(published.status).toBe(403)
  })

  it('names the missing scope when a credential cannot propose', async () => {
    as(undefined, ['guidance.read'])
    const proposeSpy = vi.spyOn(service, 'proposeUpstream')
    const res = await request(createApp())
      .post('/v1/organizations/org_1/guidance/gdnc_1/proposals')
      .set('x-876-service-token', 'token')
      .send({ body: '# Rule' })
    expect(res.status).toBe(403)
    expect(res.body.error.message).toContain('guidance.draft')
    expect(proposeSpy).not.toHaveBeenCalled()

    as({ userId: 'u_none', permissions: [] }, ['guidance.draft'])
    const operatorDenied = await request(createApp())
      .post('/v1/organizations/org_1/guidance/gdnc_1/proposals')
      .set('x-876-service-token', 'token')
      .send({ body: '# Rule' })
    expect(operatorDenied.status).toBe(403)
  })
})
