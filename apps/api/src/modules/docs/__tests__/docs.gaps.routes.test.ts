import express from 'express'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  compactDocsTemplate,
  docsGapsResponseSchema,
  type DocsGapsResult,
} from '@876/projects/contracts'
import { effectiveDocsPolicy } from './docs.policy.fixture.js'

const mocks = vi.hoisted(() => ({
  compute: vi.fn(),
  tenant: vi.fn(),
  project: vi.fn(),
  entityById: vi.fn(),
  entityByKey: vi.fn(),
  preferences: vi.fn(),
  people: vi.fn(),
  flags: vi.fn(),
  read: vi.fn(),
  edit: vi.fn(),
  teams: vi.fn(),
  projectMember: vi.fn(),
}))
vi.mock('../docs.gaps.js', () => ({ computeDocsGaps: mocks.compute }))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: mocks.tenant }))
vi.mock('../../projects/index.js', () => ({ resolveProject: mocks.project }))
vi.mock('../../software/index.js', () => ({
  findEntityById: mocks.entityById,
  findEntityByKey: mocks.entityByKey,
}))
vi.mock('../docs.policy.js', () => ({
  resolveDocsPolicy: mocks.preferences,
}))
vi.mock('../../preferences/index.js', () => ({
  resolveForProject: vi.fn(async () => []),
}))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.people,
  resolveTeamFlags: mocks.flags,
}))
vi.mock('../../teams/index.js', () => ({
  canReadTeamIssue: mocks.read,
  canEditTeamIssue: mocks.edit,
  TeamOperationError: class extends Error {},
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    project: {
      findFirst: vi.fn(async () => ({
        id: 'project-id',
        tenantId: 'tenant',
        visibility: 'organization',
      })),
    },
    projectMember: { findFirst: mocks.projectMember },
    projectTeam: { findMany: mocks.teams, count: vi.fn(async () => 1) },
  },
}))

import { errorHandler } from '../../../http/error-handler.js'
import { resolveModuleEntitlements } from '../../../platform/module-entitlements.js'
import { createDocsRouter } from '../docs.routes.js'

const result: DocsGapsResult = {
  depth: 'extensive',
  totals: { missing: 2, stub: 0, stale: 0, incomplete: 0, ok: 3 },
  unbound: [],
  gaps: [
    {
      entityId: 'entity',
      entityKey: 'api',
      entityName: 'Projects API',
      kind: 'endpoint',
      unitKey: null,
      suggestedUnitKey: 'endpoint:api/users',
      state: 'missing',
      reason: 'Publish an endpoint page covering this route.',
      missingFields: [],
      paths: ['api/users.routes.ts'],
      rule: 'endpoint',
    },
    {
      entityId: 'entity',
      entityKey: 'api',
      entityName: 'Projects API',
      kind: 'endpoint',
      unitKey: null,
      suggestedUnitKey: 'endpoint:api/teams',
      state: 'missing',
      reason: 'Publish an endpoint page covering this route.',
      missingFields: [],
      paths: ['api/teams.routes.ts'],
      rule: 'endpoint',
    },
  ],
  hasMore: true,
  nextCursor: 'next',
}

function request(path = 'gaps', query = '', authenticated = true) {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId/docs',
    createDocsRouter()
  )
  app.use(errorHandler)
  return new Promise<{
    status: number
    body: { data: unknown; error: { code: string } | null }
  }>((resolve, reject) => {
    const req = new IncomingMessage(new Socket())
    req.method = path === 'check' ? 'POST' : 'GET'
    req.url = `/v1/organizations/org/projects/project/docs/${path}${query}`
    req.headers = authenticated
      ? {
          'x-876-service-token': 'scoped-test-token',
          'x-actor-membership-id': 'mem_human',
        }
      : {}
    const res = new ServerResponse(req)
    vi.spyOn(res, 'end').mockImplementation((chunk?: unknown) => {
      resolve({
        status: res.statusCode,
        body: JSON.parse(String(chunk ?? '{}')),
      })
      return res
    })
    app(req, res, reject)
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenant.mockResolvedValue({ id: 'tenant' })
  mocks.project.mockResolvedValue({
    id: 'project-id',
    tenantId: 'tenant',
    visibility: 'organization',
  })
  mocks.entityById.mockResolvedValue(null)
  mocks.entityByKey.mockResolvedValue({ id: 'entity' })
  mocks.preferences.mockResolvedValue(
    effectiveDocsPolicy({ depth: 'extensive' })
  )
  mocks.compute.mockResolvedValue(result)
  mocks.people.mockResolvedValue([
    {
      membershipId: 'mem_human',
      userId: 'usr_human',
      organizationRole: 'staff',
      status: 'active',
      memberType: 'member',
      projectsAccess: true,
      permissions: ['projects.view', 'docs.maintain'],
    },
  ])
  mocks.flags.mockResolvedValue(new Set())
  mocks.projectMember.mockResolvedValue(null)
  mocks.teams.mockResolvedValue([{ teamId: 'team' }])
  mocks.read.mockResolvedValue(true)
  mocks.edit.mockResolvedValue(true)
  vi.mocked(resolveModuleEntitlements).mockResolvedValue(['documentation'])
})

it('returns entity gaps and one compact template per returned kind at the effective depth', async () => {
  const response = await request(
    'gaps',
    '?entity=api&limit=2&startingAfter=cursor'
  )
  expect(response.status).toBe(200)
  expect(docsGapsResponseSchema.parse(response.body.data)).toEqual({
    ...result,
    templates: { endpoint: compactDocsTemplate('endpoint', 'extensive') },
  })
  expect(mocks.entityByKey).toHaveBeenCalledWith('tenant', 'project-id', 'api')
  expect(mocks.preferences).toHaveBeenCalledWith('tenant', 'project-id')
  expect(mocks.compute).toHaveBeenCalledExactlyOnceWith({
    tenantId: 'tenant',
    projectId: 'project-id',
    entityId: 'entity',
    depth: 'extensive',
    limit: 2,
    startingAfter: 'cursor',
  })
  expect(mocks.read).toHaveBeenCalled()
  expect(mocks.edit).not.toHaveBeenCalled()
})

it('accepts an entity ID without a key lookup', async () => {
  mocks.entityById.mockResolvedValue({ id: 'entity' })
  expect((await request('gaps', '?entity=entity')).status).toBe(200)
  expect(mocks.entityByKey).not.toHaveBeenCalled()
})

it('reads the whole project with a bounded default page and standard default depth', async () => {
  mocks.preferences.mockResolvedValue([])
  mocks.compute.mockResolvedValue({
    ...result,
    depth: 'standard',
    gaps: [],
    hasMore: false,
    nextCursor: null,
  })
  const response = await request()
  expect(response.status).toBe(200)
  expect(response.body.data).toMatchObject({
    depth: 'standard',
    gaps: [],
    templates: {},
  })
  expect(mocks.compute).toHaveBeenCalledExactlyOnceWith({
    tenantId: 'tenant',
    projectId: 'project-id',
    depth: 'standard',
    limit: 50,
  })
  expect(mocks.entityById).not.toHaveBeenCalled()
})

it('hides an unreadable Project with the same error as the docs.check workflow', async () => {
  mocks.read.mockResolvedValue(false)
  mocks.edit.mockResolvedValue(false)
  const gaps = await request()
  const check = await request('check')
  expect(gaps.status).toBe(404)
  expect(gaps.body.error?.code).toBe('projects/docs-page-not-found')
  expect(gaps.body).toEqual(check.body)
  expect(check.status).toBe(gaps.status)
  expect(mocks.compute).not.toHaveBeenCalled()
})

it('requires credentials and the Documentation module before computing gaps', async () => {
  expect((await request('gaps', '', false)).status).toBe(401)
  vi.mocked(resolveModuleEntitlements).mockResolvedValue([])
  expect((await request()).status).toBe(403)
  expect(mocks.compute).not.toHaveBeenCalled()
})

it.each([
  '?limit=0',
  '?limit=51',
  '?limit=1.5',
  '?entity=',
  '?startingAfter=',
  '?depth=basic',
])('rejects invalid query %s before computing gaps', async (query) => {
  expect((await request('gaps', query)).status).toBe(400)
  expect(mocks.compute).not.toHaveBeenCalled()
})

it('returns the registered error for an entity outside the Project', async () => {
  mocks.entityByKey.mockResolvedValue(null)
  const response = await request('gaps', '?entity=elsewhere')
  expect(response.status).toBe(404)
  expect(response.body.error?.code).toBe('projects/software-entity-not-found')
  expect(mocks.compute).not.toHaveBeenCalled()
})

it('preserves the authorization error when the tenant cannot be resolved', async () => {
  mocks.tenant.mockResolvedValue(null)
  const response = await request()
  expect(response.status).toBe(503)
  expect(response.body.error?.code).toBe('projects/identity-unavailable')
  expect(mocks.compute).not.toHaveBeenCalled()
})
