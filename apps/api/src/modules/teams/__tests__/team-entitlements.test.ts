import { beforeEach, describe, expect, it, vi } from 'vitest'
const { retrieve } = vi.hoisted(() => ({ retrieve: vi.fn() }))
vi.mock('../../../providers/index.js', () => ({
  providers: {
    identity: {
      createWorkspaceClient: () => ({
        apps: { resourceEntitlements: { retrieve } },
      }),
    },
  },
}))
vi.mock('../../../providers/workspace/service.js', () => ({
  create876WorkspaceServiceClient: () => ({
    apps: { resourceEntitlements: { retrieve } },
  }),
}))
import { resolveCoreTeamEntitlements } from '../team-entitlements.js'

const response = (
  entitlements: Record<string, unknown>,
  organization_id = 'org1'
) => ({
  data: {
    object: 'app_resource_entitlements',
    organization_id,
    app_slug: '876-projects',
    entitlements,
  },
  error: null,
})
beforeEach(() => retrieve.mockResolvedValue(response({ 'teams.max': 10 })))
describe('Core Team entitlement adoption', () => {
  it('uses the shared resource grant without deriving a local subscription', async () => {
    expect(await resolveCoreTeamEntitlements('org1')).toEqual({ maxTeams: 10 })
    expect(retrieve).toHaveBeenCalledWith({
      organizationId: 'org1',
      appSlug: '876-projects',
    })
  })
  it.each([0, null])('preserves explicit limit %s', async (max) => {
    retrieve.mockResolvedValue(response({ 'teams.max': max }))
    expect(await resolveCoreTeamEntitlements('org1')).toEqual({ maxTeams: max })
  })
  it('preserves explicit advanced entitlements while leaving missing keys unavailable', async () => {
    retrieve.mockResolvedValue(
      response({
        'teams.max': 10,
        'teams.groupSync': false,
        'teams.private': true,
        'teams.hierarchyDepth': null,
        'teams.perTeamPolicy': true,
        'teamspaces.private': false,
      })
    )
    expect(await resolveCoreTeamEntitlements('org1')).toEqual({
      maxTeams: 10,
      groupSync: false,
      privateTeams: true,
      maxHierarchyDepth: null,
      perTeamPolicy: true,
      privateTeamspaces: false,
    })
  })
  it.each([
    {},
    { 'teams.max': false },
    { 'teams.max': -1 },
    { 'teams.max': '10' },
  ])('fails closed on missing/invalid resource limits %j', async (limits) => {
    retrieve.mockResolvedValue(response(limits))
    expect(await resolveCoreTeamEntitlements('org1')).toBe(null)
  })
  it('rejects mismatched organizations and unavailable Core contracts', async () => {
    retrieve.mockResolvedValue(response({ 'teams.max': 10 }, 'org2'))
    expect(await resolveCoreTeamEntitlements('org1')).toBe(null)
    retrieve.mockResolvedValue({
      data: null,
      error: { code: 'route/not-found' },
    })
    expect(await resolveCoreTeamEntitlements('org1')).toBe(null)
  })
})
