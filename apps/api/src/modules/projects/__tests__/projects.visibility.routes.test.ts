import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../../http/error-handler.js'
import { providers, setProvidersForTest } from '../../../providers/index.js'

const mocks = vi.hoisted(() => ({
  verifySessionToken: vi.fn(),
  resolveSessionAccess: vi.fn(),
  effectiveModules: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProjectRow: vi.fn(),
  projectMemberFindFirst: vi.fn(),
  projectsRepoRetrieve: vi.fn(),
  getProjectOverview: vi.fn(),
  getProjectRunsRollup: vi.fn(),
  getProjectVerificationRollup: vi.fn(),
  getProjectProgress: vi.fn(),
  getProjectProgressHistory: vi.fn(),
  getProjectProgressDrilldown: vi.fn(),
  listEntityLabels: vi.fn(),
  setEntityLabels: vi.fn(),
  listDependenciesForProject: vi.fn(),
  lockDependencies: vi.fn(),
  findDependency: vi.fn(),
  wouldCreateCycle: vi.fn(),
  insertDependency: vi.fn(),
  findDependencyById: vi.fn(),
  deleteDependency: vi.fn(),
  recordProjectEvents: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({
  prisma: {
    tenant: { findUnique: vi.fn(async () => ({ organizationId: 'org_1' })) },
    project: { findMany: vi.fn(async () => []) },
    projectMember: {
      findFirst: mocks.projectMemberFindFirst,
      findMany: vi.fn(async (...args: unknown[]) => {
        const row = await mocks.projectMemberFindFirst(...args)
        return row ? [row] : []
      }),
    },
    projectTeam: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock('../../module-state/index.js', () => ({
  effectiveModules: mocks.effectiveModules,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../projects.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../projects.service.js')>()),
  resolveProjectRow: mocks.resolveProjectRow,
}))
vi.mock('../projects.repository.js', () => ({
  retrieve: mocks.projectsRepoRetrieve,
}))
vi.mock('../project-overview.service.js', () => ({
  getProjectOverview: mocks.getProjectOverview,
}))
vi.mock('../project-runs.service.js', () => ({
  getProjectRunsRollup: mocks.getProjectRunsRollup,
}))
vi.mock('../project-verification.service.js', () => ({
  getProjectVerificationRollup: mocks.getProjectVerificationRollup,
}))
vi.mock('../project-progress.service.js', () => ({
  getProjectProgress: mocks.getProjectProgress,
  getProjectProgressHistory: mocks.getProjectProgressHistory,
  getProjectProgressDrilldown: mocks.getProjectProgressDrilldown,
}))
vi.mock('../../labels/index.js', () => ({
  listEntityLabels: mocks.listEntityLabels,
  setEntityLabels: mocks.setEntityLabels,
}))
vi.mock('../project-dependencies.repository.js', () => ({
  listDependenciesForProject: mocks.listDependenciesForProject,
  transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({})),
  lockDependencies: mocks.lockDependencies,
  findDependency: mocks.findDependency,
  wouldCreateCycle: mocks.wouldCreateCycle,
  insertDependency: mocks.insertDependency,
  findDependencyById: mocks.findDependencyById,
  deleteDependency: mocks.deleteDependency,
}))
vi.mock('../project-activity.js', () => ({
  recordProjectEvents: mocks.recordProjectEvents,
}))
vi.mock('../../teams/project-teams.routes.js', () => ({
  createProjectTeamsRouter: () => express.Router(),
}))
vi.mock('../../teams/project-collaborators.routes.js', () => ({
  createProjectCollaboratorsRouter: () => express.Router(),
}))

const { createProjectsRouter } = await import('../projects.routes.js')

const ORG = 'org_1'
const TENANT = 'ten_1'
const PRIVATE_PROJECT = {
  id: 'prj_private',
  tenantId: TENANT,
  key: 'PRIV',
  visibility: 'private',
  revision: 1,
}
const PUBLIC_PROJECT = {
  id: 'prj_public',
  tenantId: TENANT,
  key: 'PUB',
  visibility: 'organization',
  revision: 1,
}
const BASE = `/v1/organizations/${ORG}/projects/${PRIVATE_PROJECT.id}`
const SESSION = { authorization: 'Bearer person-session' }

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId/projects', createProjectsRouter())
  app.use(errorHandler)
  return app
}

beforeEach(() => {
  vi.clearAllMocks()
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: mocks.verifySessionToken,
      resolveSessionAccess: mocks.resolveSessionAccess,
    },
    entitlements: {
      resolveModules: async () => ['projects', 'delivery'],
      resolveTeamEntitlements: async () => null,
    },
  })
  mocks.effectiveModules.mockResolvedValue({
    data: ['projects', 'delivery'],
    error: null,
  })
  mocks.verifySessionToken.mockResolvedValue({
    userId: 'usr_1',
    organizationId: ORG,
    realm: 'enterprise',
  })
  mocks.resolveSessionAccess.mockResolvedValue({
    status: 'ok',
    access: {
      userId: 'usr_1',
      organizationId: ORG,
      membershipId: 'mem_1',
      organizationRole: 'staff',
      memberType: 'member',
      modules: ['projects', 'delivery'],
      permissions: ['projects.view', 'projects.edit'],
    },
  })
  mocks.resolveTenant.mockResolvedValue({ id: TENANT })
  mocks.resolveProjectRow.mockImplementation(
    async (_t: string, ref: string) =>
      ref === PRIVATE_PROJECT.id
        ? PRIVATE_PROJECT
        : ref === PUBLIC_PROJECT.id
          ? PUBLIC_PROJECT
          : null
  )
  mocks.projectsRepoRetrieve.mockImplementation(
    async (_t: string, id: string) =>
      id === PRIVATE_PROJECT.id
        ? PRIVATE_PROJECT
        : id === PUBLIC_PROJECT.id
          ? PUBLIC_PROJECT
          : null
  )
  mocks.getProjectOverview.mockResolvedValue({ data: { ok: true }, error: null })
  mocks.getProjectRunsRollup.mockResolvedValue({ data: { runs: [] }, error: null })
  mocks.getProjectVerificationRollup.mockResolvedValue({
    data: { checks: [] },
    error: null,
  })
  mocks.getProjectProgress.mockResolvedValue({ work: {} })
  mocks.getProjectProgressHistory.mockResolvedValue({
    data: { points: [] },
    error: null,
  })
  mocks.getProjectProgressDrilldown.mockResolvedValue({
    data: { items: [] },
    error: null,
  })
  mocks.listEntityLabels.mockResolvedValue({ labels: [], total: 0 })
  mocks.setEntityLabels.mockResolvedValue({ data: [], error: null })
  mocks.listDependenciesForProject.mockResolvedValue({
    blockers: [],
    blocking: [],
  })
  mocks.findDependency.mockResolvedValue(null)
  mocks.wouldCreateCycle.mockResolvedValue(false)
  mocks.insertDependency.mockResolvedValue({
    id: 'pdep_1',
    tenantId: TENANT,
    projectId: PRIVATE_PROJECT.id,
    blockedByProjectId: PUBLIC_PROJECT.id,
    createdByUserId: 'usr_1',
    createdAt: 100n,
  })
  mocks.findDependencyById.mockResolvedValue({
    id: 'pdep_1',
    tenantId: TENANT,
    projectId: PRIVATE_PROJECT.id,
    blockedByProjectId: PUBLIC_PROJECT.id,
  })
  mocks.deleteDependency.mockResolvedValue(undefined)
})

afterEach(() => {
  setProvidersForTest()
})

describe('sibling project routes enforce Project.visibility = private (Should fix 2)', () => {
  const readPaths = [
    `${BASE}/overview`,
    `${BASE}/runs`,
    `${BASE}/verification`,
    `${BASE}/progress`,
    `${BASE}/progress/history`,
    `${BASE}/progress/work?bucket=completed`,
    `${BASE}/labels`,
    `${BASE}/dependencies`,
  ]

  it('returns 404 for a non-member across all sibling read and write routes', async () => {
    const app = buildApp()
    mocks.projectMemberFindFirst.mockResolvedValue(null)

    for (const path of readPaths) {
      const res = await request(app).get(path).set(SESSION)
      expect(res.status, `GET ${path}`).toBe(404)
      expect(res.body.error?.code).toBe('projects/project-not-found')
    }

    const putLabels = await request(app)
      .put(`${BASE}/labels`)
      .set(SESSION)
      .send({ labelIds: [] })
    expect(putLabels.status).toBe(404)
    expect(putLabels.body.error?.code).toBe('projects/project-not-found')

    const addDep = await request(app)
      .post(`${BASE}/dependencies`)
      .set(SESSION)
      .send({ blockedByProjectId: PUBLIC_PROJECT.id })
    expect(addDep.status).toBe(404)
    expect(addDep.body.error?.code).toBe('projects/project-not-found')

    const delDep = await request(app)
      .delete(`${BASE}/dependencies/pdep_1`)
      .set(SESSION)
    expect(delDep.status).toBe(404)
    expect(delDep.body.error?.code).toBe('projects/project-not-found')

    // Non-member on public project cannot link a private blocker project either.
    const linkPrivateBlocker = await request(app)
      .post(`/v1/organizations/${ORG}/projects/${PUBLIC_PROJECT.id}/dependencies`)
      .set(SESSION)
      .send({ blockedByProjectId: PRIVATE_PROJECT.id })
    expect(linkPrivateBlocker.status).toBe(404)
    expect(linkPrivateBlocker.body.error?.code).toBe('projects/project-not-found')

    expect(mocks.setEntityLabels).not.toHaveBeenCalled()
    expect(mocks.insertDependency).not.toHaveBeenCalled()
    expect(mocks.deleteDependency).not.toHaveBeenCalled()
  })

  it('allows viewer members on reads (200) and blocks them on writes (403), while members can write', async () => {
    const app = buildApp()
    mocks.projectMemberFindFirst.mockResolvedValue({
      id: 'pm_viewer',
      role: 'viewer',
    })

    for (const path of readPaths) {
      const res = await request(app).get(path).set(SESSION)
      expect(res.status, `viewer GET ${path}`).toBe(200)
    }

    expect(
      (
        await request(app)
          .put(`${BASE}/labels`)
          .set(SESSION)
          .send({ labelIds: [] })
      ).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .post(`${BASE}/dependencies`)
          .set(SESSION)
          .send({ blockedByProjectId: PUBLIC_PROJECT.id })
      ).status
    ).toBe(403)
    expect(
      (await request(app).delete(`${BASE}/dependencies/pdep_1`).set(SESSION))
        .status
    ).toBe(403)

    // Member role can write labels and dependencies.
    mocks.projectMemberFindFirst.mockResolvedValue({
      id: 'pm_member',
      role: 'member',
    })
    expect(
      (
        await request(app)
          .put(`${BASE}/labels`)
          .set(SESSION)
          .send({ labelIds: [] })
      ).status
    ).toBe(200)
    expect(
      (
        await request(app)
          .post(`${BASE}/dependencies`)
          .set(SESSION)
          .send({ blockedByProjectId: PUBLIC_PROJECT.id })
      ).status
    ).toBe(201)
    expect(
      (await request(app).delete(`${BASE}/dependencies/pdep_1`).set(SESSION))
        .status
    ).toBe(200)
  })
})
