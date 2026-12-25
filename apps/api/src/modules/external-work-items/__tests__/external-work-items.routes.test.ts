import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import { completeProjectAccessPrisma } from '../../../test/project-access-prisma.js'
const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  access: vi.fn(),
  prisma: {
    issue: { findUnique: vi.fn(), findFirst: vi.fn() },
    issueIdentifierAlias: { findUnique: vi.fn() },
    project: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
    projectMember: { findFirst: vi.fn() },
  } as Record<string, Record<string, unknown>>,
  service: {
    registerInstallation: vi.fn(),
    list: vi.fn(),
    preview: vi.fn(),
    publish: vi.fn(),
    link: vi.fn(),
    get: vi.fn(),
    refresh: vi.fn(),
    update: vi.fn(),
    unlink: vi.fn(),
    getConfig: vi.fn(),
    saveConfig: vi.fn(),
    connectRepository: vi.fn(),
  },
}))
vi.mock('../external-work-items.service.js', () => mocks.service)
vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))
import { createExternalWorkItemsRouter } from '../external-work-items.routes.js'
const root = '/v1/organizations/org1/issues/PROJ-1'
async function call(
  method: string,
  path: string,
  body?: unknown,
  headers = { authorization: 'Bearer session' }
) {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId', createExternalWorkItemsRouter())
  app.use(notFoundHandler)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No address')
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    return { status: response.status, body: await response.json() }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}
beforeEach(() => {
  vi.resetAllMocks()
  delete mocks.prisma.projectMember.findMany
  delete mocks.prisma.tenant?.findUnique
  delete mocks.prisma.execution?.findFirst
  delete mocks.prisma.projectTeam?.findMany
  delete mocks.prisma.projectTeam?.findFirst
  completeProjectAccessPrisma(mocks.prisma, {
    organizationForTenant: () => 'org1',
  })
  const issue = {
    id: 'iss_1',
    projectId: 'prj_1',
    identifier: 'PROJ-1',
    tenantId: 'prjten_test_1',
  }
  ;(
    mocks.prisma.issue.findUnique as ReturnType<typeof vi.fn>
  ).mockResolvedValue(issue)
  ;(mocks.prisma.issue.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(
    issue
  )
  ;(
    mocks.prisma.issueIdentifierAlias.findUnique as ReturnType<typeof vi.fn>
  ).mockResolvedValue(null)
  const project = {
    id: 'prj_1',
    tenantId: 'prjten_test_1',
    key: 'PROJ',
    visibility: 'organization',
  }
  ;(
    mocks.prisma.project.findFirst as ReturnType<typeof vi.fn>
  ).mockResolvedValue(project)
  ;(
    mocks.prisma.project.findUnique as ReturnType<typeof vi.fn>
  ).mockResolvedValue(project)
  ;(
    mocks.prisma.project.findMany as ReturnType<typeof vi.fn>
  ).mockResolvedValue([project])
  ;(
    mocks.prisma.projectMember.findFirst as ReturnType<typeof vi.fn>
  ).mockResolvedValue(null)
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: mocks.verify,
      resolveSessionAccess: mocks.access,
      loadCoreTeamPeople: async () => [
        {
          membershipId: 'mem_human1',
          userId: 'human1',
          organizationRole: 'member',
          status: 'active',
          memberType: 'member',
          projectsAccess: true,
          permissions: ['issues.view', 'issues.edit'],
        },
      ],
    },
    entitlements: {
      resolveModules: async (_organizationId, verified) => [
        ...(verified ?? []),
      ],
      resolveTeamEntitlements: async () => null,
    },
  })
  mocks.verify.mockResolvedValue({ userId: 'human1', organizationId: 'org1' })
  mocks.access.mockResolvedValue({
    status: 'ok',
    access: {
      userId: 'human1',
      organizationId: 'org1',
      permissions: ['issues.view', 'issues.edit'],
      modules: ['issues'],
    },
  })
  for (const method of Object.values(mocks.service))
    method.mockResolvedValue({ data: { object: 'test' }, error: null })
  mocks.service.list.mockResolvedValue({ data: [], error: null })
})
describe('external issue API authorization and contracts', () => {
  it('serves Zod-generated operation contracts with route security', async () => {
    const response = await call('GET', '/v1/organizations/org1/github/openapi')
    expect(response.status).toBe(200)
    expect(response.body.openapi).toBe('3.1.0')
    expect(
      response.body.paths[
        '/v1/organizations/{organizationId}/issues/{issueRef}/github/publish'
      ].post.requestBody.content['application/json'].schema
    ).toHaveProperty('properties.document')
  })
  it('reads independent external relationships with read permission', async () => {
    expect((await call('GET', `${root}/external-work-items`)).status).toBe(200)
    expect(mocks.service.list).toHaveBeenCalledWith('org1', 'PROJ-1')
  })
  it('keeps nonexistent paths at 404 without authentication', async () => {
    expect(
      (
        await call(
          'POST',
          `${root}/github/unknown/action`,
          {},
          { authorization: '' }
        )
      ).status
    ).toBe(404)
    expect(mocks.verify).not.toHaveBeenCalled()
  })
  it('denies read-only sessions from publishing or unlinking', async () => {
    mocks.access.mockResolvedValue({
      status: 'ok',
      access: {
        userId: 'human1',
        organizationId: 'org1',
        permissions: ['issues.view'],
        modules: ['issues'],
      },
    })
    expect((await call('POST', `${root}/github/publish`, {})).status).toBe(403)
    expect((await call('DELETE', `${root}/github/extwi_1`)).status).toBe(403)
    expect(mocks.service.publish).not.toHaveBeenCalled()
    expect(mocks.service.unlink).not.toHaveBeenCalled()
  })
  it('binds session organization to the requested tenant', async () => {
    expect(
      (await call('GET', root.replace('org1', 'org2') + '/external-work-items'))
        .status
    ).toBe(403)
    expect(mocks.service.list).not.toHaveBeenCalled()
  })
  it('validates publication documents without accepting unrelated Markdown', async () => {
    expect(
      (
        await call('POST', `${root}/github/publish`, {
          body: 'arbitrary internal log',
        })
      ).status
    ).toBe(400)
    expect(mocks.service.publish).not.toHaveBeenCalled()
  })
  it('attributes valid publication to verified session instead of supplied actor', async () => {
    expect(
      (
        await call('POST', `${root}/github/publish`, {
          actorUserId: 'spoof',
          repositoryId: 'repo1',
          githubType: 'Feature',
          document: {
            type: 'feature',
            title: 'Add exports',
            summary: 'Export invoices.',
          },
        })
      ).status
    ).toBe(201)
    expect(mocks.service.publish).toHaveBeenCalledWith(
      'org1',
      'PROJ-1',
      expect.objectContaining({ actorUserId: 'human1' })
    )
  })
  it('validates existing issue number and uses session attribution on unlink', async () => {
    expect(
      (
        await call('POST', `${root}/github/link`, {
          repositoryId: 'repo1',
          githubIssueNumber: 0,
        })
      ).status
    ).toBe(400)
    expect(
      (await call('DELETE', `${root}/github/extwi_1`, { actorUserId: 'spoof' }))
        .status
    ).toBe(200)
    expect(mocks.service.unlink).toHaveBeenCalledWith(
      'org1',
      'PROJ-1',
      'extwi_1',
      'human1'
    )
  })
  it('requires platform credentials for installation configuration', async () => {
    expect(
      (
        await call('PUT', '/v1/organizations/org1/repositories/repo1/github', {
          installationId: '7',
          githubRepositoryId: '88',
        })
      ).status
    ).toBe(401)
    expect(mocks.service.connectRepository).not.toHaveBeenCalled()
  })
})
