import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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
  effectiveModules: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  retrieveProject: vi.fn(),
  resolvePageRef: vi.fn(),
  prisma: {
    project: { findFirst: vi.fn(), findMany: vi.fn() },
    projectMember: { findFirst: vi.fn() },
    projectTeam: { findMany: vi.fn() },
    docsPage: {
      findMany: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    docsPageRead: { upsert: vi.fn(), findMany: vi.fn() },
    preferenceValue: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    preferenceAudit: { create: vi.fn() },
    activityEvent: { create: vi.fn() },
    $transaction: vi.fn(),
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
vi.mock('../../teams/index.js', () => ({
  canReadTeamIssue: vi.fn(async () => true),
  canEditTeamIssue: vi.fn(async () => true),
  TeamOperationError: class TeamOperationError extends Error {
    code = 'projects/forbidden'
  },
}))
vi.mock('../../delivery/delivery.delegation-service.js', () => ({
  verifyDelegationToken: vi.fn(async () => null),
  delegationTokenOwnedByParent: vi.fn(async () => false),
}))
vi.mock('../../delivery/delivery.execution-service.js', () => ({
  retrieveExecution: vi.fn(),
  retrieveCheck: vi.fn(),
  listRunAssignedIssueIds: vi.fn(async () => ({ data: [], error: null })),
  recordAuthenticatedExecutionActivity: vi.fn(),
}))

import { createDocsRouter } from '../docs.routes.js'

const ORG_1 = 'org_1'
const ORG_2 = 'org_2'
const TEN_1 = 'ten_1'
const TEN_2 = 'ten_2'
const PRJ_1 = 'prj_1'
const SERVICE_TOKEN = 'svc_stop_gen_test'
const PERSON_TOKEN = 'person_stop_gen_token'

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

function stubPerson(userId: string, orgId: string, permissions: string[]) {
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
      loadCoreTeamPeople: async (orgId: string) =>
        orgId === ORG_1
          ? [
              {
                userId: 'usr_owner',
                membershipId: 'mem_owner',
                organizationRole: 'member',
                memberType: 'member',
                status: 'active',
                projectsAccess: true,
                permissions: ['projects.view', 'docs.maintain'],
              },
            ]
          : orgId === ORG_2
            ? [
                {
                  userId: 'usr_org2',
                  membershipId: 'mem_org2',
                  organizationRole: 'member',
                  memberType: 'member',
                  status: 'active',
                  projectsAccess: true,
                  permissions: ['projects.view', 'docs.maintain'],
                },
              ]
            : [],
    },
    entitlements: {
      resolveModules: async () => ['documentation', 'projects'],
      resolveTeamEntitlements: async () => null,
    },
    flags: {
      ...providers.flags,
      resolveTeamFlags: async () => new Set(),
    },
  })
  mocks.effectiveModules.mockResolvedValue({
    data: ['documentation', 'projects'],
    error: null,
  })
  mocks.resolveTenant.mockImplementation(async (orgId: string) =>
    orgId === ORG_1
      ? { id: TEN_1, organizationId: ORG_1 }
      : orgId === ORG_2
        ? { id: TEN_2, organizationId: ORG_2 }
        : null
  )
  mocks.resolveProject.mockImplementation(
    async (tenantId: string, projectRef: string) =>
      tenantId === TEN_1 && projectRef === PRJ_1
        ? { id: PRJ_1, tenantId: TEN_1, key: 'INV', visibility: 'organization' }
        : null
  )
  mocks.prisma.project.findFirst.mockImplementation(
    async (args: { where: { id: string; tenantId: string } }) =>
      args.where.tenantId === TEN_1 && args.where.id === PRJ_1
        ? { id: PRJ_1, tenantId: TEN_1, visibility: 'organization' }
        : null
  )
  mocks.prisma.projectMember.findFirst.mockResolvedValue({
    id: 'pm_1',
    role: 'lead',
  })
  mocks.prisma.docsPage.findMany.mockResolvedValue([
    {
      id: 'page_1',
      key: 'component:button',
      unitKey: 'component:./button',
      unitKind: 'component',
      title: 'Button',
    },
  ])
  mocks.prisma.docsPageRead.findMany.mockResolvedValue([])
  mocks.prisma.preferenceValue.findFirst.mockResolvedValue(null)
  mocks.prisma.preferenceValue.findUnique.mockResolvedValue(null)
  mocks.prisma.preferenceValue.create.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => ({
      ...data,
      revision: 1,
    })
  )
  mocks.prisma.$transaction.mockImplementation(
    async (fn: (tx: typeof mocks.prisma) => Promise<unknown>) =>
      fn(mocks.prisma)
  )
})

describe('Item 5: Stop generating unread page kinds without deleting pages', () => {
  it('records Stop generating in project preferences without deleting or archiving any DocsPage', async () => {
    const app = buildApp()
    stubPerson('usr_owner', ORG_1, ['projects.view', 'docs.maintain'])

    const stopRes = await request(app)
      .post(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/docs/page-reads/stop-generating`
      )
      .set({ authorization: `Bearer ${PERSON_TOKEN}` })
      .send({ kind: 'component', stop: true })

    expect(stopRes.status).toBe(200)
    expect(stopRes.body.data).toEqual({
      object: 'projects.docs-stopped-kinds',
      projectId: PRJ_1,
      kind: 'component',
      stopped: true,
      stoppedKinds: ['component'],
    })
    expect(mocks.prisma.preferenceValue.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: ORG_1,
          key: 'docs.stoppedKinds',
          scopeType: 'project',
          scopeId: PRJ_1,
          value: ['component'],
        }),
      })
    )
    expect(mocks.prisma.docsPage.delete).not.toHaveBeenCalled()
    expect(mocks.prisma.docsPage.deleteMany).not.toHaveBeenCalled()
    expect(mocks.prisma.docsPage.update).not.toHaveBeenCalled()
    expect(mocks.prisma.docsPage.updateMany).not.toHaveBeenCalled()

    // Page reads summary reports stoppedKinds alongside unreadKinds.
    mocks.prisma.preferenceValue.findFirst.mockResolvedValueOnce({
      value: ['component'],
    })
    const summaryRes = await request(app)
      .get(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/docs/page-reads?days=30`
      )
      .set({ authorization: `Bearer ${PERSON_TOKEN}` })
    expect(summaryRes.status).toBe(200)
    expect(summaryRes.body.data.unreadKinds).toEqual(['component'])
    expect(summaryRes.body.data.stoppedKinds).toEqual(['component'])
  })

  it('refuses non-person service callers and isolates a second organization', async () => {
    const app = buildApp()
    const svcRes = await request(app)
      .post(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/docs/page-reads/stop-generating`
      )
      .set({ 'x-876-service-token': SERVICE_TOKEN })
      .send({ kind: 'component', stop: true })
    expect(svcRes.status).toBe(403)
    expect(svcRes.body.error?.code).toBe('projects/knowledge-person-required')

    stubPerson('usr_org2', ORG_2, ['projects.view', 'docs.maintain'])
    const org2Res = await request(app)
      .post(
        `/v1/organizations/${ORG_2}/projects/${PRJ_1}/docs/page-reads/stop-generating`
      )
      .set({ authorization: `Bearer ${PERSON_TOKEN}` })
      .send({ kind: 'component', stop: true })
    expect(org2Res.status).toBe(404)
  })
})
