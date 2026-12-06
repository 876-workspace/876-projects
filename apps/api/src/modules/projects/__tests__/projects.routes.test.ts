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

const mocks = vi.hoisted(() => ({
  verifySessionToken: vi.fn(),
  resolveSessionAccess: vi.fn(),
  effectiveModules: vi.fn(),
  create: vi.fn(),
  list: vi.fn(),
  resolveTenant: vi.fn(),
  readProjectLogoBytes: vi.fn(),
  prisma: {
    project: { findMany: vi.fn(), findFirst: vi.fn() },
    projectMember: { findMany: vi.fn() },
    projectTeam: { findMany: vi.fn() },
  },
}))

vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('../../module-state/index.js', () => ({
  effectiveModules: mocks.effectiveModules,
}))
vi.mock('../../record-attachments/index.js', () => ({
  readProjectLogoBytes: mocks.readProjectLogoBytes,
}))
vi.mock('../projects.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../projects.service.js')>()),
  create: mocks.create,
  list: mocks.list,
}))

const { createProjectsRouter } = await import('../projects.routes.js')

const SERVICE_TOKEN = 'service-token'
const OPERATOR_TOKEN = 'operator-token'
const LOCAL_TOKEN = 'local-operator-token'
const ORG = 'org_projects_routes'
const BASE = `/v1/organizations/${ORG}/projects`

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId/projects', createProjectsRouter())
  app.use(errorHandler)
  return app
}

function allowSession(
  userId: string,
  permissions: string[],
  options: {
    modules?: string[]
    organizationRole?: string
    memberType?: 'member' | 'guest'
    membershipId?: string
  } = {}
) {
  mocks.verifySessionToken.mockResolvedValue({
    userId,
    organizationId: ORG,
    realm: 'enterprise',
  })
  mocks.resolveSessionAccess.mockResolvedValue({
    status: 'ok',
    access: {
      userId,
      organizationId: ORG,
      appId: 'app_projects',
      modules: options.modules ?? ['projects'],
      permissions,
      membershipId: options.membershipId ?? `mem_${userId}`,
      organizationRole: options.organizationRole ?? 'member',
      memberType: options.memberType ?? 'member',
    },
  })
}

const sampleProject = {
  object: 'projects.project',
  id: 'prj_1',
  tenantId: 'ten_1',
  name: 'Example',
  key: 'EXM',
  slug: 'example',
  description: null,
  leadUserId: null,
  leadMembershipId: null,
  visibility: 'organization',
  status: 'planned',
  health: 'no-signal',
  priority: 'none',
  updateCadence: 'off',
  updateStale: false,
  nextUpdateDue: null,
  startDate: null,
  targetDate: null,
  startDatePrecision: 'day',
  targetDatePrecision: 'day',
  revision: 0,
  nextIssueNumber: 1,
  customerId: null,
  defaultWorkItemTypeId: null,
  position: 0,
  archivedAt: null,
  createdAt: 1700000000,
  updatedAt: 1700000000,
  memberCount: 0,
  customFields: [],
  identity: { projectType: 'general', iconKey: 'folder', source: 'default' },
}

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
        ...(verified ?? ['projects']),
      ],
      resolveTeamEntitlements: async () => null,
    },
  })
  vi.clearAllMocks()
  mocks.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.prisma.project.findMany.mockResolvedValue([])
  mocks.prisma.projectMember.findMany.mockResolvedValue([])
  mocks.prisma.projectTeam.findMany.mockResolvedValue([])
  mocks.effectiveModules.mockImplementation(
    async (_org: string, entitled: readonly string[]) => ({
      data: [...entitled],
      error: null,
    })
  )
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      [SERVICE_TOKEN]: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      [OPERATOR_TOKEN]: fakePrincipal({
        scopes: ['projects.platform.manage'],
        operator: {
          userId: 'usr_operator',
          displayName: 'Operator',
          permissions: new Set(['projects.create']),
        },
      }),
      [LOCAL_TOKEN]: fakePrincipal({
        scopes: ['projects.platform.manage'],
        operator: {
          userId: 'local-operator',
          displayName: 'Local Operator',
          permissions: new Set(['projects.create']),
        },
      }),
    })
  )
  mocks.create.mockResolvedValue({ data: sampleProject, error: null })
  mocks.list.mockResolvedValue({
    data: { items: [sampleProject], hasMore: false, totalCount: 1 },
    error: null,
  })
})

describe('project logo content', () => {
  const logoPath = `${BASE}/prj_1/logo/file_1`
  const bytes = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1"/></svg>'
  )

  it('serves the current SVG with private caching and a restrictive policy', async () => {
    mocks.prisma.project.findFirst.mockResolvedValueOnce({
      ...sampleProject,
      manualIdentity: { imageFileId: 'file_1' },
    })
    mocks.readProjectLogoBytes.mockResolvedValueOnce({
      bytes,
      contentType: 'image/svg+xml',
    })
    await request(buildApp())
      .get(logoPath)
      .set('x-876-service-token', SERVICE_TOKEN)
      .expect(200)
      .expect('Content-Type', 'image/svg+xml')
      .expect(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'"
      )
      .expect('Cache-Control', 'private, no-cache')
      .expect('X-Content-Type-Options', 'nosniff')
  })

  it('does not fetch an old file or serve a logo without authorization', async () => {
    mocks.prisma.project.findFirst.mockResolvedValueOnce({
      ...sampleProject,
      manualIdentity: { imageFileId: 'file_2' },
    })
    await request(buildApp())
      .get(logoPath)
      .set('x-876-service-token', SERVICE_TOKEN)
      .expect(404)
    await request(buildApp()).get(logoPath).expect(401)
    expect(mocks.readProjectLogoBytes).not.toHaveBeenCalled()
  })
})

describe('POST /projects creator resolution', () => {
  it('accepts a verified user session and ignores spoofed actor headers', async () => {
    allowSession('usr_signed_in', ['projects.create'])

    const res = await request(buildApp())
      .post(BASE)
      .set('authorization', 'Bearer session-jwt')
      .set('x-actor-user-id', 'usr_spoofed')
      .set('x-actor-membership-id', 'mem_spoofed')
      .send({ name: 'From Session' })

    expect(res.status).toBe(201)
    expect(mocks.create).toHaveBeenCalledWith(
      ORG,
      { name: 'From Session' },
      { userId: 'usr_signed_in' }
    )
  })

  it('denies a user session without projects.create', async () => {
    allowSession('usr_reader', ['projects.view'])

    const res = await request(buildApp())
      .post(BASE)
      .set('authorization', 'Bearer session-jwt')
      .send({ name: 'Forbidden Project' })

    expect(res.status).toBe(403)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('forwards attested actor headers on trusted service requests', async () => {
    const res = await request(buildApp())
      .post(BASE)
      .set('x-876-service-token', SERVICE_TOKEN)
      .set('x-actor-user-id', 'usr_agent_owner')
      .send({ name: 'Agent Created' })

    expect(res.status).toBe(201)
    expect(mocks.create).toHaveBeenCalledWith(
      ORG,
      { name: 'Agent Created' },
      { userId: 'usr_agent_owner' }
    )
  })

  it('falls back to the verified service-token operator claim when no actor header is present', async () => {
    const res = await request(buildApp())
      .post(BASE)
      .set('x-876-service-token', OPERATOR_TOKEN)
      .send({ name: 'Operator Created' })

    expect(res.status).toBe(201)
    expect(mocks.create).toHaveBeenCalledWith(
      ORG,
      { name: 'Operator Created' },
      { userId: 'usr_operator' }
    )
  })

  it('ignores synthetic local-operator and passes undefined creator when no real actor is attested', async () => {
    const localRes = await request(buildApp())
      .post(BASE)
      .set('x-876-service-token', LOCAL_TOKEN)
      .send({ name: 'Local Created' })
    expect(localRes.status).toBe(201)
    expect(mocks.create).toHaveBeenLastCalledWith(
      ORG,
      { name: 'Local Created' },
      undefined
    )

    const systemRes = await request(buildApp())
      .post(BASE)
      .set('x-876-service-token', SERVICE_TOKEN)
      .send({ name: 'System Created' })
    expect(systemRes.status).toBe(201)
    expect(mocks.create).toHaveBeenLastCalledWith(
      ORG,
      { name: 'System Created' },
      undefined
    )
  })
})

describe('GET /projects non-member admin listing', () => {
  it('lists projects with no lead and no members for an organization admin session', async () => {
    allowSession('usr_org_admin', ['projects.view', 'projects.edit'], {
      organizationRole: 'admin',
      memberType: 'member',
    })

    const res = await request(buildApp())
      .get(BASE)
      .set('authorization', 'Bearer admin-jwt')

    expect(res.status).toBe(200)
    expect(res.body.data.data).toHaveLength(1)
    expect(res.body.data.data[0]).toMatchObject({
      id: 'prj_1',
      leadUserId: null,
      memberCount: 0,
    })
  })
})
