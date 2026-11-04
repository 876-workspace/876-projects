import { beforeEach, describe, expect, it, vi } from 'vitest'
const { transport, features, warn } = vi.hoisted(() => ({
  warn: vi.fn(),
  transport: vi.fn(),
  features: vi.fn(),
}))
vi.mock('@876/projects/shared/core/client/index', async () => ({
  ...(await vi.importActual<typeof import('@876/projects/shared/core/client/index')>(
    '@876/projects/shared/core/client/index'
  )),
  sendClientRequest: transport,
}))
vi.mock('../providers/core/platform/index.js', async () => ({
  ...(await vi.importActual<typeof import('../providers/core/platform/index.js')>(
    '../providers/core/platform/index.js'
  )),
  create876PlatformClient: () => ({ features: { evaluate: features } }),
}))
vi.mock('./logger.js', () => ({ getLogger: () => ({ warn }) }))
vi.mock('./service-credential.js', () => ({
  serviceCredential: () => ({
    headersFor: async () => ({
      data: { 'x-876-service-token': 'core-token' },
      error: null,
    }),
  }),
}))
import { SessionIdentityUnavailable } from './session-verifier.js'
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
  warn.mockReset()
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
  it('falls back to legacy flags on Core 403 and retries after the 30s cache TTL', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000)
    try {
      features.mockResolvedValue({
        data: null,
        error: {
          code: 'api-key/insufficient-scope',
          message: 'You do not have permission to perform this action.',
        },
      })
      expect(await resolveTeamFlags('org1')).toEqual(new Set())
      expect(await resolveTeamFlags('org1')).toEqual(new Set())
      expect(features).toHaveBeenCalledOnce()
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        { organizationId: 'org1', code: 'api-key/insufficient-scope' },
        'teams.flags.forbidden'
      )
      now.mockReturnValue(31_000)
      await resolveTeamFlags('org1')
      expect(features).toHaveBeenCalledTimes(2)
    } finally {
      now.mockRestore()
    }
  })
  it.each([
    ['500', 'platform/error'],
    ['network', 'network/offline'],
    ['timeout', 'network/offline'],
    ['not configured', 'service-auth/not-configured'],
  ])('fails closed without caching %s errors', async (_label, code) => {
    features.mockResolvedValue({
      data: null,
      error: { code, message: 'Core unavailable.' },
    })
    await expect(resolveTeamFlags('org1')).rejects.toBeInstanceOf(
      SessionIdentityUnavailable
    )
    await expect(resolveTeamFlags('org1')).rejects.toBeInstanceOf(
      SessionIdentityUnavailable
    )
    expect(features).toHaveBeenCalledTimes(2)
    expect(warn).not.toHaveBeenCalled()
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
