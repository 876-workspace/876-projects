import express from 'express'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../../http/error-handler.js'
import { sendProjectsError } from '../../../http/result.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { completeProjectAccessPrisma } from '../../../test/project-access-prisma.js'

const mocks = vi.hoisted(() => ({
  verifySessionToken: vi.fn(),
  resolveSessionAccess: vi.fn(),
  effectiveModules: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  listPortfolioProjects: vi.fn(),
  listProjectActivityUnion: vi.fn(),
  getProjectDocsReadiness: vi.fn(),
  getDocsPageProvenanceResult: vi.fn(),
  getIssueTracesForOrganization: vi.fn(),
  projectMemberFindFirst: vi.fn(),
  prisma: {
    project: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    projectMember: {
      findFirst: vi.fn(),
    },
    projectTeam: { findMany: vi.fn().mockResolvedValue([]) },
  } as Record<string, Record<string, unknown>>,
}))

vi.mock('../../../db/index.js', () => ({
  prisma: mocks.prisma,
}))

vi.mock(
  '../../module-state/module-state.service.js',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../../module-state/module-state.service.js')
    >()),
    effectiveModules: mocks.effectiveModules,
  })
)
vi.mock('../../tenants/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../tenants/index.js')>()),
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../projects.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../projects.service.js')>()),
  resolveProject: mocks.resolveProject,
}))
vi.mock('../project-portfolio.service.js', () => ({
  listPortfolioProjects: mocks.listPortfolioProjects,
}))
vi.mock('../project-activity.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../project-activity.js')>()),
  listProjectActivityUnion: mocks.listProjectActivityUnion,
}))
vi.mock('../project-docs.service.js', () => ({
  getProjectDocsReadiness: mocks.getProjectDocsReadiness,
  getDocsPageProvenanceResult: mocks.getDocsPageProvenanceResult,
}))
vi.mock('../project-traces.service.js', () => ({
  getIssueTracesForOrganization: mocks.getIssueTracesForOrganization,
}))

const { createProjectReadsRouter } = await import('../project-reads.routes.js')
const { createIssueTracesRouter } =
  await import('../../issues/issue-traces.routes.js')

const INTERNAL_KEY = 'test-internal-key'
const ORG = 'org_1'
const USER = 'usr_session'
const TOKEN = 'session-token'
const BASE = `/v1/organizations/${ORG}`

function buildApp(teamAllows = true) {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/projects',
    createProjectReadsRouter()
  )
  app.use(
    '/v1/organizations/:organizationId/issues',
    createIssueTracesRouter((_req, res, next) =>
      teamAllows ? next() : sendProjectsError(res, 'projects/issue-not-found')
    )
  )
  app.use(errorHandler)
  return app
}

async function get(
  path: string,
  headers: Record<string, string> = {},
  teamAllows = true
) {
  const server = buildApp(teamAllows).listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      headers,
    })
    return {
      status: response.status,
      json: (await response.json()) as {
        data: Record<string, unknown> | null
        error: { code: string } | null
      },
    }
  } finally {
    server.close()
  }
}

function allowSession(permissions: string[], modules: string[]) {
  mocks.verifySessionToken.mockResolvedValue({
    userId: USER,
    organizationId: ORG,
    realm: 'enterprise',
  })
  mocks.resolveSessionAccess.mockResolvedValue({
    status: 'ok',
    access: {
      userId: USER,
      organizationId: ORG,
      appId: 'app_projects',
      modules,
      permissions,
      membershipId: 'mem_session',
      organizationRole: 'member',
      memberType: 'member',
    },
  })
}

const session = { authorization: `Bearer ${TOKEN}` }
const service = { 'x-876-service-token': INTERNAL_KEY }

const routes = [
  {
    name: 'portfolio',
    path: `${BASE}/projects/portfolio?filters=${encodeURIComponent('{"v":1,"status":["active"]}')}&cursor=250`,
    module: 'projects',
    permission: 'projects.view',
    service: mocks.listPortfolioProjects,
    payload: {
      items: [],
      availableTeams: [],
      availableCustomers: [],
      appliedFilters: { v: 1, status: ['active'] },
      truncated: false,
      nextCursor: null,
    },
    object: 'projects.project-portfolio',
  },
  {
    name: 'activity union',
    path: `${BASE}/projects/PRJ/activity-union?limit=10&cursor=5:evt`,
    module: 'projects',
    permission: 'projects.view',
    service: mocks.listProjectActivityUnion,
    payload: {
      object: 'projects.project-activity-union',
      projectId: 'prj_1',
      items: [],
      nextCursor: null,
      hasMore: false,
    },
    object: 'projects.project-activity-union',
  },
  {
    name: 'docs readiness',
    path: `${BASE}/projects/PRJ/docs-readiness`,
    module: 'documentation',
    permission: 'projects.view',
    service: mocks.getProjectDocsReadiness,
    payload: { counts: {}, truncated: false, rows: [], byReadiness: {} },
    object: 'projects.project-docs-readiness',
  },
  {
    name: 'docs page provenance',
    path: `${BASE}/projects/PRJ/docs-provenance/pg_1`,
    module: 'documentation',
    permission: 'projects.view',
    service: mocks.getDocsPageProvenanceResult,
    payload: { plan: null, issue: null, run: null, report: null, entity: null },
    object: 'projects.docs-page-provenance',
  },
  {
    name: 'issue traces',
    path: `${BASE}/issues/CONSOLE-2/traces`,
    module: 'issues',
    permission: 'issues.view',
    service: mocks.getIssueTracesForOrganization,
    payload: {
      object: 'projects.issue-traces',
      entityLinks: [],
      planLinks: [],
      runs: [],
      criteriaCount: 0,
      docLinks: [],
    },
    object: 'projects.issue-traces',
  },
] as const

afterEach(() => setServiceAuthenticatorForTests(null))

beforeEach(() => {
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: mocks.verifySessionToken,
      resolveSessionAccess: mocks.resolveSessionAccess,
    },
    entitlements: {
      resolveModules: async (_organizationId, verified) => [
        ...(verified ?? []),
      ],
      resolveTeamEntitlements: async () => null,
    },
  })
  vi.clearAllMocks()
  mocks.prisma.projectMember.findFirst = mocks.projectMemberFindFirst
  delete mocks.prisma.projectMember.findMany
  delete mocks.prisma.tenant?.findUnique
  delete mocks.prisma.execution?.findFirst
  completeProjectAccessPrisma(mocks.prisma)
  const tenant = mocks.prisma.tenant as {
    findUnique: ReturnType<typeof vi.fn>
  }
  tenant.findUnique.mockImplementation(
    async (args?: { where?: { id?: string; organizationId?: string } }) => {
      if (args?.where?.organizationId)
        return mocks.resolveTenant(args.where.organizationId)
      if (args?.where?.id) return { id: args.where.id, organizationId: ORG }
      return null
    }
  )
  mocks.effectiveModules.mockImplementation(
    async (_org: string, entitled: readonly string[]) => ({
      data: [...entitled],
      error: null,
    })
  )
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      [INTERNAL_KEY]: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    })
  )
  mocks.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.resolveProject.mockResolvedValue({
    id: 'prj_1',
    tenantId: 'ten_1',
    visibility: 'organization',
  })
  mocks.projectMemberFindFirst.mockResolvedValue(null)
  for (const route of routes)
    route.service.mockResolvedValue({ data: route.payload, error: null })
})

describe.each(routes)('GET $name', (route) => {
  it('serves the read through the shared envelope for a permitted session', async () => {
    allowSession([route.permission], [route.module])
    const response = await get(route.path, session)
    expect(response.json).toMatchObject({ error: null })
    expect(response.status).toBe(200)
    expect(response.json.data?.object).toBe(route.object)
    expect(route.service).toHaveBeenCalledTimes(1)
  })

  it('serves a scoped service credential', async () => {
    const response = await get(route.path, service)
    expect(response.status).toBe(200)
    expect(route.service).toHaveBeenCalledTimes(1)
  })

  it('denies a request with no credential', async () => {
    const response = await get(route.path)
    expect(response.status).toBe(401)
    expect(response.json.error?.code).toBe('projects/unauthorized')
    expect(route.service).not.toHaveBeenCalled()
  })

  it('denies a session without the permission', async () => {
    allowSession([], [route.module])
    const response = await get(route.path, session)
    expect(response.status).toBe(403)
    expect(response.json.error?.code).toBe('projects/forbidden')
    expect(response.json.data).toBeNull()
    expect(route.service).not.toHaveBeenCalled()
  })

  it('denies a session without the module', async () => {
    allowSession([route.permission], ['unrelated'])
    const response = await get(route.path, session)
    expect(response.status).toBe(403)
    expect(route.service).not.toHaveBeenCalled()
  })

  it('denies a token minted for another organization', async () => {
    mocks.verifySessionToken.mockResolvedValue({
      userId: USER,
      organizationId: 'org_other',
      realm: 'enterprise',
    })
    const response = await get(route.path, session)
    expect(response.status).toBe(403)
    expect(route.service).not.toHaveBeenCalled()
  })
})

describe('scope enforcement', () => {
  it('portfolio rejects malformed and invalid filters', async () => {
    allowSession(['projects.view'], ['projects'])
    const malformed = await get(
      `${BASE}/projects/portfolio?filters=not-json`,
      session
    )
    expect(malformed.status).toBe(400)
    const invalid = await get(
      `${BASE}/projects/portfolio?filters=${encodeURIComponent('{"bogus":1}')}`,
      session
    )
    expect(invalid.status).toBe(400)
    expect(mocks.listPortfolioProjects).not.toHaveBeenCalled()
  })

  it('portfolio passes filters and cursor to the service', async () => {
    allowSession(['projects.view'], ['projects'])
    await get(routes[0].path, session)
    expect(mocks.listPortfolioProjects).toHaveBeenCalledWith(
      ORG,
      { v: 1, status: ['active'] },
      {
        cursor: '250',
        actor: expect.objectContaining({
          kind: 'person',
          userId: USER,
          executionId: null,
          delegatedProjectId: null,
        }),
      }
    )
  })

  it('activity union is scoped to the resolved tenant and Project and keeps paging', async () => {
    allowSession(['projects.view'], ['projects'])
    await get(routes[1].path, session)
    expect(mocks.resolveProject).toHaveBeenCalledWith('ten_1', 'PRJ')
    expect(mocks.listProjectActivityUnion).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      { limit: 10, cursor: '5:evt' }
    )
  })

  it('answers an unknown Project with the existing not-found error, not empty data', async () => {
    allowSession(['projects.view'], ['projects', 'documentation'])
    mocks.resolveProject.mockResolvedValue(null)
    for (const path of [
      `${BASE}/projects/NOPE/activity-union`,
      `${BASE}/projects/NOPE/docs-readiness`,
      `${BASE}/projects/NOPE/docs-provenance/pg_1`,
    ]) {
      const response = await get(path, session)
      expect(response.status).toBe(404)
      expect(response.json.error?.code).toBe('projects/project-not-found')
      expect(response.json.data).toBeNull()
    }
    expect(mocks.listProjectActivityUnion).not.toHaveBeenCalled()
    expect(mocks.getProjectDocsReadiness).not.toHaveBeenCalled()
    expect(mocks.getDocsPageProvenanceResult).not.toHaveBeenCalled()
  })

  it('answers an unresolved organization with the tenant error', async () => {
    allowSession(['projects.view'], ['projects'])
    mocks.resolveTenant.mockResolvedValue(null)
    const response = await get(`${BASE}/projects/PRJ/activity-union`, session)
    expect(response.json.error?.code).toBe('projects/tenant-not-found')
    expect(response.json.data).toBeNull()
  })

  it('issue traces apply the Issue Team authorization', async () => {
    allowSession(['issues.view'], ['issues'])
    const response = await get(routes[4].path, session, false)
    expect(response.status).toBe(404)
    expect(response.json.error?.code).toBe('projects/issue-not-found')
    expect(mocks.getIssueTracesForOrganization).not.toHaveBeenCalled()
  })

  it('issue traces pass the organization and Issue reference to the service', async () => {
    allowSession(['issues.view'], ['issues'])
    await get(routes[4].path, session)
    expect(mocks.getIssueTracesForOrganization).toHaveBeenCalledWith(
      ORG,
      'CONSOLE-2'
    )
  })

  it('hides private-project activity-union, docs-readiness, and docs-provenance from non-members (Should fix 2)', async () => {
    allowSession(['projects.view'], ['projects', 'documentation'])
    mocks.resolveProject.mockResolvedValue({
      id: 'prj_private',
      tenantId: 'ten_1',
      visibility: 'private',
    })

    // Non-member receives 404 on all three sibling read routes.
    mocks.projectMemberFindFirst.mockResolvedValue(null)
    for (const path of [
      `${BASE}/projects/prj_private/activity-union`,
      `${BASE}/projects/prj_private/docs-readiness`,
      `${BASE}/projects/prj_private/docs-provenance/pg_1`,
    ]) {
      const response = await get(path, session)
      expect(response.status, path).toBe(404)
      expect(response.json.error?.code).toBe('projects/project-not-found')
    }
    expect(mocks.listProjectActivityUnion).not.toHaveBeenCalled()
    expect(mocks.getProjectDocsReadiness).not.toHaveBeenCalled()
    expect(mocks.getDocsPageProvenanceResult).not.toHaveBeenCalled()

    // Member receives 200 on all three routes.
    mocks.projectMemberFindFirst.mockResolvedValue({
      id: 'pm_1',
      role: 'viewer',
    })
    for (const path of [
      `${BASE}/projects/prj_private/activity-union`,
      `${BASE}/projects/prj_private/docs-readiness`,
      `${BASE}/projects/prj_private/docs-provenance/pg_1`,
    ]) {
      const response = await get(path, session)
      expect(response.status, path).toBe(200)
    }
  })
})
