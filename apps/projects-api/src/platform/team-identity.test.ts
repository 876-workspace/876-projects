import { beforeEach, describe, expect, it, vi } from 'vitest'
const { transport, features } = vi.hoisted(() => ({
  transport: vi.fn(),
  features: vi.fn(),
}))
vi.mock('@876/core/client', async () => ({
  ...(await vi.importActual<typeof import('@876/core/client')>(
    '@876/core/client'
  )),
  sendClientRequest: transport,
}))
vi.mock('@876/core/platform', async () => ({
  ...(await vi.importActual<typeof import('@876/core/platform')>(
    '@876/core/platform'
  )),
  create876PlatformClient: () => ({ features: { evaluate: features } }),
}))
vi.mock('./service-credential.js', () => ({
  serviceCredential: () => ({
    headersFor: async () => ({
      data: { 'x-876-service-token': 'core-token' },
      error: null,
    }),
  }),
}))
import {
  clearTeamFlagCache,
  loadCoreTeamPeople,
  resolveTeamFlags,
} from './team-identity.js'

const member = {
  id: 'm1',
  user_id: 'u1',
  organization_id: 'org1',
  role: 'staff',
  status: 'active',
  member_type: 'member',
}
const assignment = {
  id: 'a1',
  membership_id: 'm1',
  user_id: 'u1',
  organization_id: 'org1',
  app_slug: '876-projects',
  assigned: true,
  entitled: true,
  status: 'active',
  revoked_at: null,
  effective_permissions: ['projects.view'],
}
function page(data: unknown[], has_more = false) {
  return {
    ok: true,
    networkError: null,
    status: 200,
    payload: { data: { data, has_more }, error: null },
  }
}
beforeEach(() => {
  clearTeamFlagCache()
  features.mockReset()
  vi.stubEnv('API_URL', 'https://core.example')
  transport.mockImplementation(async (_runtime, input) =>
    input.path.startsWith('/memberships?') ? page([member]) : page([assignment])
  )
  features.mockResolvedValue({
    data: {
      data: [
        { slug: 'projects_teams_schema', enabled: true },
        { slug: 'projects_private_teams', enabled: false },
      ],
    },
    error: null,
  })
})
describe('canonical Core People projection', () => {
  it('resolves Membership and app entitlement together', async () => {
    expect(await loadCoreTeamPeople('org1')).toEqual([
      {
        membershipId: 'm1',
        userId: 'u1',
        organizationRole: 'staff',
        status: 'active',
        memberType: 'member',
        projectsAccess: true,
        permissions: ['projects.view'],
      },
    ])
    expect(
      transport.mock.calls.every(([, input]) => input.method === 'GET')
    ).toBe(true)
  })
  it('preserves absent guest metadata as unknown', async () => {
    transport.mockImplementation(async (_runtime, input) =>
      input.path.startsWith('/memberships?')
        ? page([{ ...member, member_type: undefined }])
        : page([assignment])
    )
    expect((await loadCoreTeamPeople('org1'))[0].memberType).toBe('unknown')
  })
  it.each([
    { ...assignment, revoked_at: 100 },
    { ...assignment, entitled: false },
    { ...assignment, assigned: false },
    { ...assignment, app_slug: 'another-app' },
    { ...assignment, user_id: 'another-user' },
  ])('requires a live, subject-matched Projects assignment %j', async (row) => {
    transport.mockImplementation(async (_runtime, input) =>
      input.path.startsWith('/memberships?') ? page([member]) : page([row])
    )
    expect((await loadCoreTeamPeople('org1'))[0].projectsAccess).toBe(false)
  })
  it('rejects upstream failures and incomplete pages instead of returning an empty directory', async () => {
    transport.mockResolvedValue({ ok: false, status: 503, payload: null })
    await expect(loadCoreTeamPeople('org1')).rejects.toThrow()
    transport.mockResolvedValue(page([], true))
    await expect(loadCoreTeamPeople('org1')).rejects.toThrow('Incomplete')
  })
  it('rejects cross-organization directory rows', async () => {
    transport.mockImplementation(async (_runtime, input) =>
      input.path.startsWith('/memberships?')
        ? page([{ ...member, organization_id: 'org2' }])
        : page([assignment])
    )
    await expect(loadCoreTeamPeople('org1')).rejects.toThrow(
      'different organization'
    )
  })
  it('disabled flags never become enabled from being present in a response', async () => {
    expect(await resolveTeamFlags('org1')).toEqual(
      new Set(['projects_teams_schema'])
    )
  })
  it('caches successful flag evaluations but not Core failures', async () => {
    await resolveTeamFlags('org1')
    await resolveTeamFlags('org1')
    expect(features).toHaveBeenCalledOnce()

    features.mockResolvedValue({ data: null, error: { code: 'core/down' } })
    await expect(resolveTeamFlags('org2')).rejects.toThrow()
    await expect(resolveTeamFlags('org2')).rejects.toThrow()
    expect(features).toHaveBeenCalledTimes(3)
  })
})
