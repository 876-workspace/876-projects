import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { providers, setProvidersForTest } from '../../providers/index.js'
import { errorHandler } from '../../http/error-handler.js'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  identity: vi.fn(),
  modules: vi.fn(),
  customModules: vi.fn(),
  unread: vi.fn(),
  teamContext: vi.fn(),
  teams: vi.fn(),
  counts: vi.fn(),
  preference: vi.fn(),
  actor: vi.fn(),
}))
vi.mock('../tenants/index.js', () => ({
  resolveTenant: mocks.tenant,
  readWorkspaceIdentity: mocks.identity,
  verifiedMember: () => ({ userId: 'usr_1' }),
}))
vi.mock('../../http/module-access.js', () => ({
  organizationModules: mocks.modules,
}))
vi.mock('../custom-modules/index.js', () => ({
  listModules: mocks.customModules,
}))
vi.mock('../automation/index.js', () => ({
  countUnreadNotifications: mocks.unread,
}))
vi.mock('../teams/index.js', () => ({
  loadTeamContext: mocks.teamContext,
  listTriageEnabledTeams: mocks.teams,
}))
vi.mock('../work-structure/index.js', () => ({
  countTriageByTeam: mocks.counts,
}))
vi.mock('../preferences/index.js', () => ({ retrieve: mocks.preference }))
vi.mock('../software/project-access.js', () => ({
  resolveProjectActor: mocks.actor,
  isPlainService: () => true,
  getAccessibleProjectScope: vi.fn(),
}))

const { createAppFrameRouter } = await import('./app-frame.routes.js')

const app = express()
app.use('/v1/organizations/:organizationId', createAppFrameRouter())
app.use(errorHandler)

const frame = (organizationId = 'org_1', userId = 'usr_1') =>
  request(app)
    .get(`/v1/organizations/${organizationId}/app-frame?userId=${userId}`)
    .set('x-876-service-token', 'scoped-test-token')
    .set('x-actor-session-token', 'person-token')

const customModule = {
  object: 'projects.custom-module',
  id: 'cmod_1',
  scope: 'org',
  projectId: null,
  key: 'vendors',
  singularName: 'Vendor',
  pluralName: 'Vendors',
  icon: null,
  version: 1,
  restrictedToRoleKeys: [],
  createdAt: 1,
  updatedAt: 1,
}
const preference = {
  key: 'interaction.personalControls',
  value: {},
  source: 'default',
  sourceScopeId: null,
  lockedBy: null,
  revision: null,
  enforced: false,
}
const unavailable = () => Promise.reject(new Error('database is down'))

beforeEach(() => {
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: async () => ({
        userId: 'usr_1',
        organizationId: 'org_1',
        realm: 'enterprise',
      }),
      // The person is a member of `org_1` and of no other organization.
      resolveSessionAccess: async ({ organizationId, userId }) =>
        organizationId === 'org_1'
          ? {
              status: 'ok',
              access: {
                userId,
                organizationId,
                appId: 'app',
                modules: [],
                permissions: ['projects.view'],
              },
            }
          : { status: 'denied' },
    },
  })
  mocks.tenant.mockResolvedValue({ id: 'tenant_1' })
  mocks.modules.mockResolvedValue(['projects', 'custom-data'])
  mocks.customModules.mockResolvedValue({ data: [customModule], error: null })
  mocks.identity.mockResolvedValue({
    name: 'Works',
    icon: 'star',
    urlKey: 'works',
  })
  mocks.unread.mockResolvedValue(4)
  mocks.teamContext.mockResolvedValue({
    context: { principal: { tenantId: 'tenant_1' } },
    error: null,
  })
  mocks.teams.mockResolvedValue([
    { id: 'team_1', name: 'Web', key: 'WEB' },
    { id: 'team_2', name: 'App', key: 'APP' },
  ])
  mocks.counts.mockResolvedValue(new Map([['team_2', 3]]))
  mocks.preference.mockResolvedValue(preference)
})

describe('app frame', () => {
  it('answers every part, with a count for each Team from one read', async () => {
    const response = await frame()

    expect(response.status).toBe(200)
    expect(response.body.data).toMatchObject({
      customModules: [customModule],
      unreadNotificationCount: 4,
      triageTeams: [
        { id: 'team_1', count: 0 },
        { id: 'team_2', count: 3 },
      ],
      unavailable: [],
    })
    expect(mocks.counts).toHaveBeenCalledExactlyOnceWith('tenant_1', [
      'team_1',
      'team_2',
    ])
    expect(mocks.modules).toHaveBeenCalledOnce()
  })

  it.each([
    [
      'customModules',
      () => mocks.customModules.mockImplementation(unavailable),
    ],
    ['workspace', () => mocks.identity.mockImplementation(unavailable)],
    [
      'unreadNotificationCount',
      () => mocks.unread.mockImplementation(unavailable),
    ],
    ['triageTeams', () => mocks.counts.mockImplementation(unavailable)],
    [
      'preferences.interaction',
      () =>
        mocks.preference.mockImplementation(async (_org, key) =>
          key === 'interaction.personalControls' ? unavailable() : preference
        ),
    ],
    [
      'preferences.theme',
      () =>
        mocks.preference.mockImplementation(async (_org, key) =>
          key === 'appearance.personalTheme' ? unavailable() : preference
        ),
    ],
  ])('names %s when it alone fails', async (part, breakIt) => {
    breakIt()

    const response = await frame()

    expect(response.status).toBe(200)
    expect(response.body.data.unavailable).toEqual([part])
  })

  it('names the parts that needed the modules when those cannot be read', async () => {
    mocks.modules.mockResolvedValue(null)

    const response = await frame()

    expect(response.body.data.unavailable).toEqual([
      'customModules',
      'unreadNotificationCount',
      'triageTeams',
    ])
    expect(response.body.data.workspace).toMatchObject({ name: 'Works' })
  })

  it('treats a module that is off as an empty part, not a failed one', async () => {
    mocks.modules.mockResolvedValue([])

    const response = await frame()

    expect(response.body.data).toMatchObject({
      customModules: [],
      unreadNotificationCount: 0,
      triageTeams: [],
      unavailable: [],
    })
    expect(mocks.customModules).not.toHaveBeenCalled()
  })

  it('refuses another organization and another person before reading', async () => {
    expect((await frame('org_2')).status).toBe(403)
    expect((await frame('org_1', 'usr_2')).status).toBe(403)
    expect(mocks.unread).not.toHaveBeenCalled()
    expect(mocks.preference).not.toHaveBeenCalled()
  })

  it('keeps the code that says the tenant is missing', async () => {
    mocks.tenant.mockResolvedValue(null)

    const response = await frame()

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/tenant-not-found')
  })
})
