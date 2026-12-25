import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { completeProjectAccessPrisma } from '../../../test/project-access-prisma.js'

const mocks = vi.hoisted(() => ({
  verifySessionToken: vi.fn(),
  resolveSessionAccess: vi.fn(),
  loadCoreTeamPeople: vi.fn(),
  canReadTeamIssue: vi.fn(),
  effectiveModules: vi.fn(),
  verifyDelegationToken: vi.fn(),
  recordAuthenticatedExecutionActivity: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  retrieveProject: vi.fn(),
  resolvePageRef: vi.fn(),
  resolveTeamFlags: vi.fn(),
  prisma: {
    project: { findFirst: vi.fn(), findMany: vi.fn() },
    projectMember: { findFirst: vi.fn() },
    projectTeam: { findMany: vi.fn() },
    docsPage: { findMany: vi.fn() },
    docsPageRead: { upsert: vi.fn(), findMany: vi.fn() },
  },
}))

vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../../module-state/index.js', () => ({
  effectiveModules: mocks.effectiveModules,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
  retrieve: mocks.retrieveProject,
}))
vi.mock('../docs.repository.js', () => ({
  resolvePageRef: mocks.resolvePageRef,
}))
vi.mock('../../teams/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../teams/index.js')>()),
  canReadTeamIssue: mocks.canReadTeamIssue,
}))
vi.mock('../../delivery/delivery.delegation-service.js', () => ({
  verifyDelegationToken: mocks.verifyDelegationToken,
  delegationTokenOwnedByParent: vi.fn(async () => false),
}))
vi.mock('../../delivery/delivery.execution-service.js', () => ({
  retrieveExecution: vi.fn(),
  retrieveCheck: vi.fn(),
  listRunAssignedIssueIds: vi.fn(async () => ({ data: [], error: null })),
  recordAuthenticatedExecutionActivity:
    mocks.recordAuthenticatedExecutionActivity,
}))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.loadCoreTeamPeople,
  resolveTeamFlags: mocks.resolveTeamFlags,
}))

import '../../delivery/index.js'
import { createDocsRouter } from '../docs.routes.js'

const ORG_1 = 'org_1'
const ORG_2 = 'org_2'
const TEN_1 = 'ten_1'
const TEN_2 = 'ten_2'
const PRJ_1 = 'prj_1'
const PRJ_2 = 'prj_2'
const PRJ_PRIV = 'prj_private'
const SERVICE_TOKEN = 'scoped-service-token'
const WORKER_TOKEN = 'pjdt_worker_secret'
const PERSON_TOKEN = 'verified-person-session'

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId/docs',
    createDocsRouter()
  )
  app.use(errorHandler)
  return app
}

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
  mocks.loadCoreTeamPeople.mockResolvedValue([])
  mocks.canReadTeamIssue.mockResolvedValue(true)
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
  mocks.retrieveProject.mockResolvedValue({
    data: { id: PRJ_1, key: 'PROJ' },
    error: null,
  })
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
  mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
  mocks.prisma.projectTeam.findMany.mockResolvedValue([])
  mocks.resolvePageRef.mockImplementation(
    async (tenantId: string, projectId: string, pageRef: string) =>
      tenantId === TEN_1 && projectId === PRJ_1 && pageRef === 'dpg_1'
        ? {
            page: {
              id: 'dpg_1',
              visibility: 'internal',
              lifecycle: 'active',
              archivedAt: null,
            },
          }
        : null
  )
  mocks.prisma.docsPageRead.upsert.mockImplementation(
    async ({
      create,
    }: {
      create: { id: string; pageId: string; day: number; count: number }
    }) => ({
      id: create.id,
      pageId: create.pageId,
      day: create.day,
      count: 2,
    })
  )
  mocks.prisma.docsPage.findMany.mockResolvedValue([
    {
      id: 'dpg_1',
      key: 'module/invoices',
      unitKey: 'module:invoices',
      unitKind: 'module',
      title: 'Invoices',
    },
    {
      id: 'dpg_2',
      key: 'endpoint/post-invoices',
      unitKey: 'endpoint:post-invoices',
      unitKind: 'endpoint',
      title: 'Create invoice',
    },
  ])
  mocks.prisma.docsPageRead.findMany.mockResolvedValue([
    { pageId: 'dpg_1', userId: 'usr_viewer', day: 20780, count: 3 },
    { pageId: 'dpg_1', userId: 'usr_owner', day: 20781, count: 2 },
  ])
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
                'documentation.read',
                'software.read',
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

describe('Docs page-read routes', () => {
  it('enforces non-member 404, viewer 201/200, permissions 403, worker default-deny 403, service-key person-only POST / 200 GET, and second-org isolation', async () => {
    const app = buildApp()

    // Person without permissions -> 403
    stubPerson('usr_guest', [])
    expect(
      (
        await request(app)
          .post(
            `/v1/organizations/${ORG_1}/projects/${PRJ_1}/docs/pages/dpg_1/reads`
          )
          .set('authorization', `Bearer ${PERSON_TOKEN}`)
      ).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .get(`/v1/organizations/${ORG_1}/projects/${PRJ_1}/docs/page-reads`)
          .set('authorization', `Bearer ${PERSON_TOKEN}`)
      ).status
    ).toBe(403)

    // Non-member on private project -> 404 on both POST and GET
    stubPerson('usr_outsider', ['projects.view'])
    mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
    expect(
      (
        await request(app)
          .post(
            `/v1/organizations/${ORG_1}/projects/${PRJ_PRIV}/docs/pages/dpg_1/reads`
          )
          .set('authorization', `Bearer ${PERSON_TOKEN}`)
      ).status
    ).toBe(404)
    expect(
      (
        await request(app)
          .get(
            `/v1/organizations/${ORG_1}/projects/${PRJ_PRIV}/docs/page-reads`
          )
          .set('authorization', `Bearer ${PERSON_TOKEN}`)
      ).status
    ).toBe(404)

    // Viewer member -> 201 on POST (counts human read) and 200 on GET (summary with unreadKinds)
    stubPerson('usr_viewer', ['projects.view'])
    mocks.prisma.projectMember.findFirst.mockResolvedValue({
      id: 'pm_viewer',
      role: 'viewer',
    })
    const recorded = await request(app)
      .post(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/docs/pages/dpg_1/reads`
      )
      .set('authorization', `Bearer ${PERSON_TOKEN}`)
    expect(recorded.status).toBe(201)
    expect(recorded.body.data).toMatchObject({
      object: 'projects.docs-page-read',
      pageId: 'dpg_1',
      count: 2,
    })

    const summary = await request(app)
      .get(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/docs/page-reads?days=60`
      )
      .set('authorization', `Bearer ${PERSON_TOKEN}`)
    expect(summary.status).toBe(200)
    expect(summary.body.data).toMatchObject({
      object: 'projects.docs-page-reads',
      projectId: PRJ_1,
      days: 60,
      totalReads: 5,
      uniqueReaders: 2,
      unreadKinds: ['endpoint'],
    })
    expect(summary.body.data.byPage[0]).toMatchObject({
      pageId: 'dpg_1',
      totalReads: 5,
      uniqueReaders: 2,
      lastReadDay: 20781,
    })

    // Worker credentials: default-deny 403 on BOTH same project and other project
    for (const project of [PRJ_1, PRJ_2]) {
      expect(
        (
          await request(app)
            .post(
              `/v1/organizations/${ORG_1}/projects/${project}/docs/pages/dpg_1/reads`
            )
            .set('authorization', `Bearer ${WORKER_TOKEN}`)
        ).status
      ).toBe(403)
      expect(
        (
          await request(app)
            .get(
              `/v1/organizations/${ORG_1}/projects/${project}/docs/page-reads`
            )
            .set('authorization', `Bearer ${WORKER_TOKEN}`)
        ).status
      ).toBe(403)
    }

    // Service key: POST refused (person-only, ignores forged x-actor-user-id), GET allowed
    mocks.resolveTeamFlags.mockResolvedValue(new Set())
    const servicePost = await request(app)
      .post(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/docs/pages/dpg_1/reads`
      )
      .set('x-876-service-token', SERVICE_TOKEN)
      .set('x-actor-user-id', 'usr_forged')
    expect(servicePost.status).toBe(403)
    expect(servicePost.body.error.code).toBe(
      'projects/knowledge-person-required'
    )

    const serviceGet = await request(app)
      .get(`/v1/organizations/${ORG_1}/projects/${PRJ_1}/docs/page-reads`)
      .set('x-876-service-token', SERVICE_TOKEN)
    expect(serviceGet.status).toBe(200)

    // Second organization isolation
    mocks.resolveTeamFlags.mockResolvedValue(new Set())
    stubPerson('usr_org2', ['projects.view'], ORG_2)
    const org2Post = await request(app)
      .post(
        `/v1/organizations/${ORG_2}/projects/${PRJ_1}/docs/pages/dpg_1/reads`
      )
      .set('authorization', `Bearer ${PERSON_TOKEN}`)
    expect(org2Post.status).toBe(404)
    expect(org2Post.body.error.code).toBe('projects/docs-page-not-found')
  })
})
