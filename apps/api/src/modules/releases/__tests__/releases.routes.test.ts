import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../http/session-auth.js', () => ({
  requireInternalKeyOrSession: (requirement: {
    module: string
    permission: string
  }) => Object.assign(() => undefined, { requirement }),
  getSessionUserId: vi.fn(),
}))
vi.mock('../releases.controller.js', () =>
  Object.fromEntries(
    [
      'list',
      'retrieve',
      'page',
      'update',
      'remove',
      'recordDeployment',
      'listUnits',
      'createUnit',
      'retrieveUnit',
      'updateUnit',
      'unitStatus',
      'prepare',
      'createChangeEntry',
      'listChangeEntries',
      'rollback',
      'updateDeployment',
      'currentDeployments',
      'unitImpact',
      'unitImpactGoal',
      'unitCompare',
      'shipped',
      'notesContext',
      'updateNotes',
      'approveNotes',
      'whatsNew',
      'publicChangelog',
    ].map((name) => [name, vi.fn()])
  )
)

const {
  createReleasesRouter,
  createReleaseUnitsRouter,
  createPublicChangelogRouter,
  createDeploymentsRouter,
  createOrganizationDeploymentsRouter,
  createOrganizationReleasesRouter,
} = await import('../releases.routes.js')

type Layer = {
  route?: {
    path: string
    methods: Record<string, boolean>
    stack: { handle: { requirement?: { permission: string } } }[]
  }
}

function permissionOf(
  router: unknown,
  method: string,
  path: string
): string | undefined {
  const layer = (router as { stack: Layer[] }).stack.find(
    (entry) => entry.route?.path === path && entry.route.methods[method]
  )
  return layer?.route?.stack
    .map((entry) => entry.handle.requirement?.permission)
    .find((permission) => permission !== undefined)
}

describe('release routes', () => {
  const releases = createReleasesRouter()
  const unitsRouter = createReleaseUnitsRouter()

  it.each([
    ['get', '/', 'projects.view'],
    ['post', '/', 'projects.edit'],
    ['get', '/:unitId', 'projects.view'],
    ['patch', '/:unitId', 'projects.edit'],
    ['get', '/:unitId/status', 'projects.view'],
    ['get', '/:unitId/whats-new', 'projects.view'],
    ['post', '/:unitId/releases/prepare', 'releases.manage'],
    ['post', '/:unitId/change-entries', 'projects.edit'],
    ['get', '/:unitId/change-entries', 'projects.view'],
    ['post', '/:unitId/rollback', 'deployments.promote'],
    ['get', '/:unitId/impact', 'projects.view'],
    ['post', '/:unitId/impact/goal', 'releases.manage'],
    ['get', '/:unitId/compare', 'projects.view'],
  ])('unit %s %s requires %s', (method, path, permission) => {
    expect(permissionOf(unitsRouter, method, path)).toBe(permission)
  })

  it.each([
    ['get', '/', 'projects.view'],
    ['get', '/:releaseId', 'projects.view'],
    ['get', '/:releaseId/notes-context', 'projects.view'],
    ['patch', '/:releaseId/notes', 'releases.manage'],
    ['post', '/:releaseId/notes/:view/approve', 'releases.publish'],
    ['patch', '/:releaseId', 'releases.manage'],
    ['post', '/:releaseId/deployments', 'deployments.record'],
  ])('release %s %s requires %s', (method, path, permission) => {
    expect(permissionOf(releases, method, path)).toBe(permission)
  })

  it('guards deployment updates and the organization read', () => {
    expect(
      permissionOf(createDeploymentsRouter(), 'patch', '/:deploymentId')
    ).toBe('deployments.record')
    expect(
      permissionOf(createOrganizationDeploymentsRouter(), 'get', '/current')
    ).toBe('projects.view')
  })

  it('guards the shipped report', () => {
    expect(
      permissionOf(createOrganizationReleasesRouter(), 'get', '/shipped')
    ).toBe('projects.view')
  })

  it('exposes the public changelog unauthenticated and without old shapes', () => {
    expect(
      permissionOf(
        createPublicChangelogRouter(),
        'get',
        '/:organizationSlug/:unitKey'
      )
    ).toBeUndefined()
    expect(permissionOf(releases, 'post', '/')).toBeUndefined()
    expect(permissionOf(releases, 'post', '/prepare')).toBeUndefined()
  })
})
