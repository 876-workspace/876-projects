import express from 'express'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { beforeEach, expect, it, vi } from 'vitest'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import { SessionIdentityUnavailable } from '../../../platform/identity-unavailable.js'

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  access: vi.fn(),
  people: vi.fn(),
  approve: vi.fn(),
  detail: vi.fn(),
  resolveProject: vi.fn(),
  projectMember: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: { projectMember: { findFirst: mocks.projectMember } },
}))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.people,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'tenant' })),
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
}))
vi.mock('../docs.repository.js', () => ({
  resolvePageRef: vi.fn(async () => ({ page: { id: 'page' } })),
}))
vi.mock('../docs.approval.repository.js', () => ({
  approvePending: mocks.approve,
}))
vi.mock('../docs.reads.js', () => ({ retrieveDetail: mocks.detail }))
vi.mock('../docs-team-authorization.js', () => ({
  docsTeamAuthorization:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
}))
import { createDocsRouter } from '../docs.routes.js'
import { errorHandler } from '../../../http/error-handler.js'

function post(headers: Record<string, string>) {
  const app = express()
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
    req.method = 'POST'
    req.url = '/v1/organizations/org/projects/project/docs/pages/page/approve'
    req.headers = headers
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
  vi.clearAllMocks()
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: mocks.verify,
      resolveSessionAccess: mocks.access,
    },
    entitlements: {
      resolveModules: async () => ['documentation'],
      resolveTeamEntitlements: async () => null,
    },
  })
  mocks.verify.mockResolvedValue({
    userId: 'user',
    organizationId: 'org',
    realm: 'enterprise',
  })
  mocks.access.mockResolvedValue({
    status: 'ok',
    access: {
      userId: 'user',
      organizationId: 'org',
      permissions: ['docs.maintain'],
      modules: ['documentation'],
    },
  })
  mocks.people.mockResolvedValue([
    {
      userId: 'user',
      membershipId: 'membership',
      status: 'active',
      projectsAccess: true,
      permissions: ['docs.maintain'],
      memberType: 'member',
    },
  ])
  mocks.resolveProject.mockResolvedValue({
    id: 'project',
    tenantId: 'tenant',
    visibility: 'organization',
  })
  mocks.projectMember.mockResolvedValue(null)
  mocks.approve.mockResolvedValue('approved')
  mocks.detail.mockResolvedValue({
    data: {
      approval: {
        awaiting: false,
        approvedBy: { id: 'membership', name: 'Ada' },
      },
    },
    error: null,
  })
})

it('approves as the verified maintainer and returns the page detail', async () => {
  const result = await post({ authorization: 'Bearer person' })
  expect(result.status).toBe(200)
  expect(mocks.approve).toHaveBeenCalledWith(
    'tenant',
    'project',
    'page',
    { membershipId: 'membership', userId: 'user' },
    expect.any(BigInt)
  )
  expect(result.body.data).toMatchObject({ approval: { awaiting: false } })
})
it('rejects an agent credential even when it spoofs a maintainer membership', async () => {
  const result = await post({
    'x-876-service-token': 'scoped-test-token',
    'x-actor-membership-id': 'membership',
  })
  expect(result.status).toBe(403)
  expect(result.body.error?.code).toBe('projects/docs-approval-forbidden')
  expect(mocks.approve).not.toHaveBeenCalled()
})
it('rejects a verified person without docs.maintain', async () => {
  mocks.people.mockResolvedValue([
    {
      userId: 'user',
      membershipId: 'membership',
      status: 'active',
      projectsAccess: true,
      permissions: ['docs.view'],
    },
  ])
  const result = await post({ authorization: 'Bearer person' })
  expect(result.status).toBe(403)
  expect(result.body.error?.code).toBe('projects/docs-approval-forbidden')
  expect(mocks.approve).not.toHaveBeenCalled()
})
it('returns the registered error when nothing awaits approval', async () => {
  mocks.approve.mockResolvedValue('not-pending')
  const result = await post({ authorization: 'Bearer person' })
  expect(result.status).toBe(409)
  expect(result.body.error?.code).toBe('projects/docs-approval-not-pending')
})
it('does not accept a session for a different organization', async () => {
  mocks.verify.mockResolvedValue({ userId: 'user', organizationId: 'other' })
  expect((await post({ authorization: 'Bearer person' })).status).toBe(403)
  expect(mocks.approve).not.toHaveBeenCalled()
})

it('returns an identity outage without publishing when the person directory is unavailable', async () => {
  mocks.people.mockRejectedValue(new SessionIdentityUnavailable())
  const result = await post({ authorization: 'Bearer person' })
  expect(result.status).toBe(503)
  expect(result.body.error?.code).toBe('projects/identity-unavailable')
  expect(mocks.approve).not.toHaveBeenCalled()
})

it('hides private-project approval from non-members (404), blocks viewers (403), and passes actor to retrieveDetail (Should fix 2)', async () => {
  mocks.resolveProject.mockResolvedValue({
    id: 'project',
    tenantId: 'tenant',
    visibility: 'private',
  })
  mocks.projectMember.mockResolvedValueOnce(null)
  const nonMember = await post({ authorization: 'Bearer person' })
  expect(nonMember.status).toBe(404)
  expect(nonMember.body.error?.code).toBe('projects/project-not-found')
  expect(mocks.approve).not.toHaveBeenCalled()
  expect(mocks.detail).not.toHaveBeenCalled()

  mocks.projectMember.mockResolvedValueOnce({ id: 'pm_v', role: 'viewer' })
  const viewer = await post({ authorization: 'Bearer person' })
  expect(viewer.status).toBe(403)
  expect(viewer.body.error?.code).toBe('projects/forbidden')
  expect(mocks.approve).not.toHaveBeenCalled()

  mocks.projectMember.mockResolvedValueOnce({ id: 'pm_m', role: 'member' })
  const member = await post({ authorization: 'Bearer person' })
  expect(member.status).toBe(200)
  expect(mocks.detail).toHaveBeenCalledWith(
    'org',
    'project',
    'page',
    expect.objectContaining({
      actor: expect.objectContaining({ kind: 'person', userId: 'user' }),
    })
  )
})
