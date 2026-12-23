import type { AccessContext } from '@876/projects/shared/core/access/index'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ resolve: vi.fn(), accessToken: 'tok' }))
vi.mock('./session.js', () => ({
  getAuthSession: async () => ({
    user: { id: 'usr_1' },
    accessToken: mocks.accessToken,
  }),
  isSignedSession: (session: { user: unknown }) => session.user != null,
}))
vi.mock('./api-context.js', () => ({
  getProjectsApiContext: async () => ({ orgId: 'org_1', userId: 'usr_1' }),
}))
vi.mock('./access-context.js', async () => ({
  ...(await vi.importActual<typeof import('./access-context.js')>(
    './access-context.js'
  )),
  resolveAccessContext: mocks.resolve,
}))
import { requireApiAccess, requireApiPermission } from './api-permission.js'

const requirement = {
  module: 'delivery',
  permission: 'delivery.view',
  feature: 'projects-agents',
}
let context: AccessContext
beforeEach(() => {
  context = {
    subject: { userId: 'usr_1' },
    modules: ['delivery'],
    permissions: ['delivery.view', 'settings.edit'],
    features: ['projects-agents'],
    experiments: {},
  }
  mocks.resolve.mockImplementation(async () => ({ status: 'ok', context }))
})

describe('independent API access planes', () => {
  it('requires a maintainer permission and never authorizes an empty requirement', async () => {
    context.modules = ['documentation']
    context.permissions = ['projects.view']
    expect(
      (
        await requireApiAccess({
          module: 'documentation',
          anyPermission: ['docs.maintain', 'projects.edit'],
        })
      ).response?.status
    ).toBe(403)
    context.permissions = ['docs.maintain']
    expect(
      (
        await requireApiAccess({
          module: 'documentation',
          anyPermission: ['docs.maintain', 'projects.edit'],
        })
      ).response
    ).toBeNull()
    expect(
      (await requireApiAccess({ module: 'documentation', anyPermission: [] }))
        .response?.status
    ).toBe(403)
    expect(
      (await requireApiAccess({ module: 'documentation' })).response?.status
    ).toBe(403)
  })
  it('authorizes only when all required planes permit access', async () => {
    expect(await requireApiAccess(requirement)).toEqual({
      response: null,
      orgId: 'org_1',
      userId: 'usr_1',
    })
  })
  it.each(['modules', 'permissions', 'features'] as const)(
    'denies absent %s despite an experiment assignment',
    async (plane) => {
      context[plane] = []
      context.experiments = { 'projects-agents': 'treatment' }
      expect((await requireApiAccess(requirement)).response?.status).toBe(403)
    }
  )
  it('permits settings control when the target functional module is disabled', async () => {
    context.modules = []
    expect(await requireApiPermission('settings.edit')).toEqual({
      response: null,
      orgId: 'org_1',
      userId: 'usr_1',
    })
  })
  it('requires every listed module for a composed report surface', async () => {
    context.modules = ['reports', 'time-tracking']
    context.permissions = ['projects.view']
    expect(
      await requireApiAccess({
        module: ['reports', 'time-tracking'],
        permission: 'projects.view',
      })
    ).toEqual({ response: null, orgId: 'org_1', userId: 'usr_1' })
    context.modules = ['reports']
    expect(
      (
        await requireApiAccess({
          module: ['reports', 'time-tracking'],
          permission: 'projects.view',
        })
      ).response?.status
    ).toBe(403)
  })
  it('reports a module that is off without requiring it', async () => {
    expect(
      await requireApiAccess({ ...requirement, report: ['usage-dashboards'] })
    ).toEqual({
      response: null,
      orgId: 'org_1',
      userId: 'usr_1',
      modules: { 'usage-dashboards': false },
    })
    context.modules = ['delivery', 'usage-dashboards']
    expect(
      await requireApiAccess({ ...requirement, report: ['usage-dashboards'] })
    ).toMatchObject({ modules: { 'usage-dashboards': true } })
  })
  it('still refuses a requirement that names no permission', async () => {
    context.modules = ['delivery', 'usage-dashboards']
    expect(
      (
        await requireApiAccess({
          module: 'usage-dashboards',
          report: ['usage-dashboards'],
        })
      ).response?.status
    ).toBe(403)
  })
  it('reports an unavailable access resolver as 503', async () => {
    mocks.resolve.mockResolvedValueOnce({
      status: 'unavailable',
      code: 'projects/identity-unavailable',
    })
    expect((await requireApiAccess(requirement)).response?.status).toBe(503)
  })
  it('reports a refused session token as 401 so the client signs in again', async () => {
    const claims = Buffer.from(
      JSON.stringify({ iat: Math.floor(Date.now() / 1000) - 3600 })
    ).toString('base64url')
    mocks.accessToken = `h.${claims}.s`
    mocks.resolve.mockResolvedValueOnce({
      status: 'unavailable',
      code: 'projects/unauthorized',
    })
    expect((await requireApiAccess(requirement)).response?.status).toBe(401)
    mocks.resolve.mockResolvedValueOnce({
      status: 'unavailable',
      code: 'auth/invalid-token',
    })
    expect((await requireApiPermission('delivery.view')).response?.status).toBe(
      401
    )
  })
})
