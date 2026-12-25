import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import { providers, setProvidersForTest } from '../../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'
import { completeProjectAccessPrisma } from '../../test/project-access-prisma.js'

const mocks = vi.hoisted(() => ({
  verifySessionToken: vi.fn(),
  resolveSessionAccess: vi.fn(),
  loadCoreTeamPeople: vi.fn(),
  canReadTeamIssue: vi.fn(),
  canEditTeamIssue: vi.fn(),
  effectiveModules: vi.fn(),
  verifyDelegationToken: vi.fn(),
  recordAuthenticatedExecutionActivity: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  retrieveProject: vi.fn(),
  resolveTeamFlags: vi.fn(),
  prisma: {
    project: { findFirst: vi.fn(), findMany: vi.fn() },
    projectMember: { findFirst: vi.fn() },
    projectTeam: { findMany: vi.fn() },
    softwareEntity: { findFirst: vi.fn() },
    attachmentLink: { findMany: vi.fn() },
    walkthrough: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    walkthroughStep: {
      deleteMany: vi.fn(),
    },
    activityEvent: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}))

vi.mock('../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../module-state/index.js', () => ({
  effectiveModules: mocks.effectiveModules,
}))
vi.mock('../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
  retrieve: mocks.retrieveProject,
}))
vi.mock('../teams/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../teams/index.js')>()),
  canReadTeamIssue: mocks.canReadTeamIssue,
  canEditTeamIssue: mocks.canEditTeamIssue,
}))
vi.mock('../delivery/delivery.delegation-service.js', () => ({
  verifyDelegationToken: mocks.verifyDelegationToken,
  delegationTokenOwnedByParent: vi.fn(async () => false),
}))
vi.mock('../delivery/delivery.execution-service.js', () => ({
  retrieveExecution: vi.fn(),
  retrieveCheck: vi.fn(),
  listRunAssignedIssueIds: vi.fn(async () => ({ data: [], error: null })),
  recordAuthenticatedExecutionActivity:
    mocks.recordAuthenticatedExecutionActivity,
}))
vi.mock('../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.loadCoreTeamPeople,
  resolveTeamFlags: mocks.resolveTeamFlags,
}))

import '../delivery/index.js'
import { createKnowledgeRouter } from './knowledge.routes.js'

const ORG_1 = 'org_1'
const ORG_2 = 'org_2'
const TEN_1 = 'ten_1'
const TEN_2 = 'ten_2'
const PRJ_1 = 'prj_1'
const PRJ_2 = 'prj_2'
const PRJ_PRIV = 'prj_private'
const ENTITY_1 = 'swent_1'
const WLK_1 = 'wlk_1'
const SERVICE_TOKEN = 'scoped-service-token'
const WORKER_TOKEN = 'pjdt_worker_secret'
const PERSON_TOKEN = 'verified-person-session'
const NOW = 1792199000n

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId',
    createKnowledgeRouter()
  )
  app.use(errorHandler)
  return app
}

const sampleWalkthroughRow = {
  id: WLK_1,
  tenantId: TEN_1,
  projectId: PRJ_1,
  entityId: ENTITY_1,
  title: 'Verify invoice void flow',
  demoOrganizationNote: 'Use Demo Org A',
  createdByUserId: 'usr_editor',
  createdByExecutionId: null,
  createdAt: NOW,
  updatedAt: NOW,
  steps: [
    {
      id: 'wlks_2',
      tenantId: TEN_1,
      walkthroughId: WLK_1,
      position: 1,
      instruction: 'Click Void invoice',
      expected: 'Invoice status becomes void and credit is released',
      attachmentId: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'wlks_1',
      tenantId: TEN_1,
      walkthroughId: WLK_1,
      position: 0,
      instruction: 'Open an issued invoice',
      expected: 'Void button is enabled',
      attachmentId: 'att_1',
      createdAt: NOW,
      updatedAt: NOW,
    },
  ],
}

const validPayload = {
  entity: ENTITY_1,
  title: 'Verify invoice void flow',
  demoOrganizationNote: 'Use Demo Org A',
  steps: [
    {
      instruction: 'Open an issued invoice',
      expected: 'Void button is enabled',
      attachmentId: 'att_1',
    },
    {
      instruction: 'Click Void invoice',
      expected: 'Invoice status becomes void and credit is released',
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  completeProjectAccessPrisma(mocks.prisma, {
    organizationForTenant: (tenantId) =>
      tenantId === TEN_1 ? ORG_1 : tenantId === TEN_2 ? ORG_2 : null,
  })
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      [SERVICE_TOKEN]: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    })
  )
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: mocks.verifySessionToken,
      resolveSessionAccess: mocks.resolveSessionAccess,
      loadCoreTeamPeople: mocks.loadCoreTeamPeople,
    },
    entitlements: {
      resolveModules: async () => ['documentation', 'projects'],
      resolveTeamEntitlements: async () => null,
    },
    flags: {
      ...providers.flags,
      resolveTeamFlags: mocks.resolveTeamFlags,
    },
  })
  mocks.effectiveModules.mockResolvedValue({
    data: ['documentation', 'projects', 'delivery'],
    error: null,
  })
  mocks.resolveTeamFlags.mockResolvedValue(new Set())
  mocks.loadCoreTeamPeople.mockResolvedValue([
    {
      userId: 'usr_editor',
      membershipId: 'mem_editor',
      status: 'active',
      projectsAccess: true,
      permissions: ['projects.view', 'docs.maintain'],
      memberType: 'member',
    },
    {
      userId: 'usr_viewer',
      membershipId: 'mem_viewer',
      status: 'active',
      projectsAccess: true,
      permissions: ['projects.view', 'docs.maintain'],
      memberType: 'member',
    },
    {
      userId: 'usr_outsider',
      membershipId: 'mem_outsider',
      status: 'active',
      projectsAccess: true,
      permissions: ['projects.view', 'docs.maintain'],
      memberType: 'member',
    },
  ])
  mocks.canReadTeamIssue.mockResolvedValue(true)
  mocks.canEditTeamIssue.mockResolvedValue(true)
  mocks.resolveTenant.mockImplementation(async (orgId: string) =>
    orgId === ORG_1 ? { id: TEN_1 } : orgId === ORG_2 ? { id: TEN_2 } : null
  )
  mocks.resolveProject.mockImplementation(
    async (tenantId: string, ref: string) => {
      if (tenantId === TEN_1 && ref === PRJ_1)
        return {
          id: PRJ_1,
          tenantId: TEN_1,
          key: 'PROJ',
          visibility: 'organization',
        }
      if (tenantId === TEN_1 && ref === PRJ_2)
        return {
          id: PRJ_2,
          tenantId: TEN_1,
          key: 'OTHER',
          visibility: 'organization',
        }
      if (tenantId === TEN_1 && ref === PRJ_PRIV)
        return {
          id: PRJ_PRIV,
          tenantId: TEN_1,
          key: 'PRIV',
          visibility: 'private',
        }
      if (tenantId === TEN_2 && ref === PRJ_1)
        return {
          id: PRJ_1,
          tenantId: TEN_2,
          key: 'ORG2',
          visibility: 'organization',
        }
      return null
    }
  )
  mocks.retrieveProject.mockImplementation(
    async (orgId: string, ref: string) => {
      if (orgId === ORG_1 && (ref === PRJ_1 || ref === 'PROJ'))
        return { data: { id: PRJ_1, key: 'PROJ' }, error: null }
      if (orgId === ORG_1 && (ref === PRJ_2 || ref === 'OTHER'))
        return { data: { id: PRJ_2, key: 'OTHER' }, error: null }
      return {
        data: null,
        error: {
          code: 'projects/project-not-found',
          message: 'Not found',
          httpStatus: 404,
        },
      }
    }
  )
  mocks.prisma.project.findFirst.mockImplementation(
    async ({ where }: { where: { id: string; tenantId: string } }) => {
      if (where.tenantId === TEN_1 && where.id === PRJ_1)
        return { id: PRJ_1, tenantId: TEN_1, visibility: 'organization' }
      if (where.tenantId === TEN_1 && where.id === PRJ_2)
        return { id: PRJ_2, tenantId: TEN_1, visibility: 'organization' }
      if (where.tenantId === TEN_1 && where.id === PRJ_PRIV)
        return { id: PRJ_PRIV, tenantId: TEN_1, visibility: 'private' }
      if (where.tenantId === TEN_2 && where.id === PRJ_1)
        return { id: PRJ_1, tenantId: TEN_2, visibility: 'organization' }
      return null
    }
  )
  mocks.prisma.projectTeam.findMany.mockResolvedValue([])
  mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
  mocks.prisma.softwareEntity.findFirst.mockResolvedValue({
    id: ENTITY_1,
    key: 'invoices',
    name: 'Invoices',
    kind: 'module',
  })
  mocks.prisma.attachmentLink.findMany.mockResolvedValue([{ id: 'att_1' }])
  mocks.prisma.walkthrough.findMany.mockResolvedValue([sampleWalkthroughRow])
  mocks.prisma.walkthrough.findFirst.mockImplementation(
    async ({
      where,
    }: {
      where: { id?: string; tenantId?: string; projectId?: string }
    }) =>
      where.id === WLK_1 &&
      where.tenantId === TEN_1 &&
      where.projectId === PRJ_1
        ? sampleWalkthroughRow
        : null
  )
  mocks.prisma.walkthrough.create.mockResolvedValue(sampleWalkthroughRow)
  mocks.prisma.walkthrough.update.mockResolvedValue(sampleWalkthroughRow)
  mocks.prisma.walkthrough.delete.mockResolvedValue(sampleWalkthroughRow)
  mocks.prisma.walkthroughStep.deleteMany.mockResolvedValue({ count: 2 })
  mocks.prisma.activityEvent.create.mockResolvedValue({})
  mocks.prisma.$transaction.mockImplementation(
    async (fn: (tx: unknown) => unknown) => fn(mocks.prisma)
  )
  mocks.verifyDelegationToken.mockImplementation(
    async (organizationId: string, token: string) =>
      organizationId === ORG_1 && token === WORKER_TOKEN
        ? {
            data: {
              tokenId: 'dtok_1',
              executionId: 'agex_worker',
              runId: 'imprun_1',
              projectId: PRJ_1,
              issueIds: ['iss_1'],
              scopeRole: 'worker',
              capabilities: [
                'projects.read',
                'software.read',
                'software_change.propose',
              ],
            },
            error: null,
          }
        : { data: null, error: { code: 'projects/unauthorized' } }
  )
  mocks.recordAuthenticatedExecutionActivity.mockResolvedValue(undefined)
})

afterEach(() => {
  setServiceAuthenticatorForTests(null)
})

function stubPerson(userId: string, permissions: string[], orgId = ORG_1) {
  mocks.verifySessionToken.mockResolvedValue({
    userId,
    organizationId: orgId,
    realm: 'enterprise',
  })
  mocks.resolveSessionAccess.mockResolvedValue({
    status: 'ok',
    access: {
      userId,
      organizationId: orgId,
      membershipId: `mem_${userId}`,
      organizationRole: 'staff',
      memberType: 'member',
      permissions,
      modules: ['documentation'],
    },
  })
}

describe('Walkthrough API routes', () => {
  it('enforces non-member 404, viewer read 200 / write 403, permissions 403, and editor CRUD', async () => {
    const app = buildApp()

    // No permissions -> 403
    stubPerson('usr_editor', [])
    expect(
      (
        await request(app)
          .get(`/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs`)
          .set('authorization', `Bearer ${PERSON_TOKEN}`)
      ).status
    ).toBe(403)

    // Non-member on private project -> 404 on every route
    stubPerson('usr_outsider', ['projects.view', 'docs.maintain'])
    mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
    for (const req of [
      request(app).get(
        `/v1/organizations/${ORG_1}/projects/${PRJ_PRIV}/walkthroughs`
      ),
      request(app).get(
        `/v1/organizations/${ORG_1}/projects/${PRJ_PRIV}/walkthroughs/${WLK_1}`
      ),
      request(app)
        .post(`/v1/organizations/${ORG_1}/projects/${PRJ_PRIV}/walkthroughs`)
        .send(validPayload),
      request(app)
        .patch(
          `/v1/organizations/${ORG_1}/projects/${PRJ_PRIV}/walkthroughs/${WLK_1}`
        )
        .send({ title: 'Edited' }),
      request(app).delete(
        `/v1/organizations/${ORG_1}/projects/${PRJ_PRIV}/walkthroughs/${WLK_1}`
      ),
    ]) {
      const res = await req.set('authorization', `Bearer ${PERSON_TOKEN}`)
      expect(res.status).toBe(404)
      expect(res.body.error.code).toBe('projects/project-not-found')
    }

    // Viewer member -> 200 on reads, 403 on writes
    stubPerson('usr_viewer', ['projects.view', 'docs.maintain'])
    mocks.prisma.projectMember.findFirst.mockResolvedValue({
      id: 'pm_viewer',
      role: 'viewer',
    })
    const viewerList = await request(app)
      .get(`/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs`)
      .set('authorization', `Bearer ${PERSON_TOKEN}`)
    expect(viewerList.status).toBe(200)
    expect(
      viewerList.body.data.data[0].steps.map(
        (s: { position: number }) => s.position
      )
    ).toEqual([0, 1])

    const viewerGet = await request(app)
      .get(`/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs/${WLK_1}`)
      .set('authorization', `Bearer ${PERSON_TOKEN}`)
    expect(viewerGet.status).toBe(200)

    for (const req of [
      request(app)
        .post(`/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs`)
        .send(validPayload),
      request(app)
        .patch(
          `/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs/${WLK_1}`
        )
        .send({ title: 'Edited' }),
      request(app).delete(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs/${WLK_1}`
      ),
    ]) {
      const res = await req.set('authorization', `Bearer ${PERSON_TOKEN}`)
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('projects/forbidden')
    }

    // Editor member -> 201 create, 200 patch (replaces steps), 200 delete + audit events
    stubPerson('usr_editor', ['projects.view', 'docs.maintain'])
    mocks.prisma.projectMember.findFirst.mockResolvedValue({
      id: 'pm_editor',
      role: 'editor',
    })
    const created = await request(app)
      .post(`/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs`)
      .set('authorization', `Bearer ${PERSON_TOKEN}`)
      .send(validPayload)
    expect(created.status).toBe(201)
    expect(created.body.data.id).toBe(WLK_1)

    const updated = await request(app)
      .patch(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs/${WLK_1}`
      )
      .set('authorization', `Bearer ${PERSON_TOKEN}`)
      .send({
        title: 'Updated title',
        steps: [{ instruction: 'Step 1', expected: 'Done' }],
      })
    expect(updated.status).toBe(200)
    expect(mocks.prisma.walkthroughStep.deleteMany).toHaveBeenCalledOnce()

    const deleted = await request(app)
      .delete(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs/${WLK_1}`
      )
      .set('authorization', `Bearer ${PERSON_TOKEN}`)
    expect(deleted.status).toBe(200)
    expect(deleted.body.data).toEqual({
      object: 'projects.walkthrough',
      id: WLK_1,
      deleted: true,
    })
    expect(mocks.prisma.activityEvent.create).toHaveBeenCalledTimes(3)
  })

  it('enforces worker project scoping, default-deny DELETE for workers, service-key access, and second-org isolation', async () => {
    const app = buildApp()
    mocks.resolveTeamFlags.mockResolvedValue(new Set())

    // Worker granted PRJ_1 cannot touch PRJ_2 (worker-other-project -> 403)
    for (const req of [
      request(app).get(
        `/v1/organizations/${ORG_1}/projects/${PRJ_2}/walkthroughs`
      ),
      request(app).get(
        `/v1/organizations/${ORG_1}/projects/${PRJ_2}/walkthroughs/${WLK_1}`
      ),
      request(app)
        .post(`/v1/organizations/${ORG_1}/projects/${PRJ_2}/walkthroughs`)
        .send(validPayload),
      request(app)
        .patch(
          `/v1/organizations/${ORG_1}/projects/${PRJ_2}/walkthroughs/${WLK_1}`
        )
        .send({ title: 'No' }),
      request(app).delete(
        `/v1/organizations/${ORG_1}/projects/${PRJ_2}/walkthroughs/${WLK_1}`
      ),
    ]) {
      const res = await req.set('authorization', `Bearer ${WORKER_TOKEN}`)
      expect(res.status).toBe(403)
    }

    // Worker granted PRJ_1 can read/create/update on PRJ_1, but DELETE is default-deny 403
    expect(
      (
        await request(app)
          .get(`/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs`)
          .set('authorization', `Bearer ${WORKER_TOKEN}`)
      ).status
    ).toBe(200)
    expect(
      (
        await request(app)
          .post(`/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs`)
          .set('authorization', `Bearer ${WORKER_TOKEN}`)
          .send(validPayload)
      ).status
    ).toBe(201)
    expect(
      (
        await request(app)
          .patch(
            `/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs/${WLK_1}`
          )
          .set('authorization', `Bearer ${WORKER_TOKEN}`)
          .send({ title: 'Worker edit' })
      ).status
    ).toBe(200)
    expect(
      (
        await request(app)
          .delete(
            `/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs/${WLK_1}`
          )
          .set('authorization', `Bearer ${WORKER_TOKEN}`)
      ).status
    ).toBe(403)

    // Service key without actor succeeds even when Team enforcement is ON
    expect(
      (
        await request(app)
          .get(`/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs`)
          .set('x-876-service-token', SERVICE_TOKEN)
      ).status
    ).toBe(200)
    expect(
      (
        await request(app)
          .delete(
            `/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs/${WLK_1}`
          )
          .set('x-876-service-token', SERVICE_TOKEN)
      ).status
    ).toBe(200)

    // Cross-project attachmentId rejected with 404
    mocks.prisma.attachmentLink.findMany.mockResolvedValueOnce([])
    const badAttachment = await request(app)
      .post(`/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs`)
      .set('x-876-service-token', SERVICE_TOKEN)
      .send(validPayload)
    expect(badAttachment.status).toBe(404)
    expect(badAttachment.body.error.code).toBe(
      'projects/attachment-link-not-found'
    )

    // Foreign/hidden cursor returns empty list without passing cursor to findMany
    mocks.prisma.walkthrough.findMany.mockClear()
    const badCursor = await request(app)
      .get(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/walkthroughs?starting_after=wlk_other_tenant`
      )
      .set('x-876-service-token', SERVICE_TOKEN)
    expect(badCursor.status).toBe(200)
    expect(badCursor.body.data.data).toEqual([])
    expect(mocks.prisma.walkthrough.findMany).not.toHaveBeenCalled()

    // Second organization isolation
    mocks.resolveTeamFlags.mockResolvedValue(new Set())
    stubPerson('usr_org2', ['projects.view', 'docs.maintain'], ORG_2)
    const org2Get = await request(app)
      .get(`/v1/organizations/${ORG_2}/projects/${PRJ_1}/walkthroughs/${WLK_1}`)
      .set('authorization', `Bearer ${PERSON_TOKEN}`)
    expect(org2Get.status).toBe(404)
    expect(org2Get.body.error.code).toBe('projects/walkthrough-not-found')
  })
})
