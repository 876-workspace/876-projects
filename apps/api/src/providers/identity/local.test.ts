import { entitlementsLocal } from '../entitlements/local.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const { repository } = vi.hoisted(() => ({
  repository: {
    user: vi.fn(),
    userByEmail: vi.fn(),
    membership: vi.fn(),
    memberships: vi.fn(),
    routingMemberships: vi.fn(),
    organization: vi.fn(),
    modules: vi.fn(),
    flags: vi.fn(),
    session: vi.fn(),
    createSession: vi.fn(),
    revokeSession: vi.fn(),
  },
}))
vi.mock('./local.repository.js', () => ({
  localIdentityRepository: repository,
}))
import { identityLocal } from './local.js'
import {
  hashLocalPassword,
  checkLocalPassword,
  createLocalSession,
  loginLocal,
} from './local-auth.js'

it('keeps the hosted auth bridge unavailable in local mode', async () => {
  const response = await identityLocal.proxyAuth('/auth/login', {
    method: 'POST',
    headers: new Headers(),
    search: '',
  })
  expect(response.status).toBe(404)
  expect(await response.json()).toMatchObject({
    error: { code: 'auth/unavailable' },
  })
  expect(fetch).not.toHaveBeenCalled()
})

const member = () => ({
  id: 'mem_local',
  organizationId: 'org_local',
  userId: 'user_local',
  role: 'admin',
  memberType: 'member',
  active: true,
  permissions: ['projects.read'],
  user: {
    id: 'user_local',
    email: 'admin@example.org',
    name: 'Administrator',
    active: true,
  },
  organization: { active: true },
})
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('LOCAL_AUTH_SECRET', 'a-local-secret-that-is-at-least-32-bytes')
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('Unexpected network access')
    })
  )
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-25T12:00:00Z'))
  repository.membership.mockResolvedValue(member())
  repository.organization.mockResolvedValue({ id: 'org_local', active: true })
  repository.memberships.mockResolvedValue([member()])
  repository.modules.mockResolvedValue([{ key: 'projects' }])
  repository.flags.mockResolvedValue([{ key: 'teams' }])
  repository.user.mockResolvedValue(member().user)
  repository.createSession.mockImplementation(async (data) => {
    repository.session.mockResolvedValue({
      ...data,
      revokedAt: null,
      user: { active: true },
      organization: { active: true },
    })
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('local identity', () => {
  it('exposes host directory, workspace and account projections from local records', async () => {
    repository.routingMemberships.mockResolvedValue([
      {
        ...member(),
        organization: {
          id: 'org_local',
          name: 'Local team',
          slug: 'local-team',
          active: true,
        },
      },
    ])
    const platform = identityLocal.createHostPlatformClient()
    expect(
      (await platform.memberships.listRouting({ userId: 'user_local' })).data
        ?.data[0]?.organization.slug
    ).toBe('local-team')
    expect(
      (await platform.users.retrieve({ id: 'user_local' })).data?.email
    ).toBe('admin@example.org')
    expect(
      (await platform.features.evaluateDetails({ organizationId: 'org_local' }))
        .data?.data[0]
    ).toMatchObject({ rollout_source: 'local', enabled: true })
    expect(
      (
        await platform.subscriptions.retrieve({
          organizationId: 'org_local',
          appSlug: '876-projects',
        })
      ).data?.app_id
    ).toBe('projects-local')
    expect(
      (
        await platform.provisioning.retrievePublished(
          'application',
          '876-projects'
        )
      ).error?.message
    ).toContain('not available in local mode')
    const session = await createLocalSession('user_local', 'org_local')
    const workspace = identityLocal.createHostWorkspaceClient(session!.token)
    expect(
      (await workspace.members.retrieveMe('org_local')).data?.permissions
    ).toEqual(['projects.read'])
    expect((await workspace.members.list('org_local')).data?.data).toHaveLength(
      1
    )
    expect((await workspace.members.list('org_other')).error).toBeTruthy()
    expect(
      (await workspace.appMemberships.listForMember('org_local', 'mem_local'))
        .data?.data[0]?.effective_permissions
    ).toEqual(['projects.read'])
    const account = identityLocal.createHostAccountClient(session!.token)
    expect(
      (
        await account.appMemberships.me.retrieve({
          organizationId: 'org_local',
          appId: 'projects-local',
        })
      ).data?.entitled_modules
    ).toEqual(['projects'])
    expect(
      (
        await account.appMemberships.me.retrieve({
          organizationId: 'org_local',
          appId: 'another-app',
        })
      ).error
    ).toBeTruthy()
    expect(
      (
        await identityLocal
          .createHostAccountClient()
          .appMemberships.me.retrieve({
            organizationId: 'org_local',
            appId: 'projects-local',
          })
      ).error
    ).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  })
  it('hashes and verifies passwords without storing plaintext', async () => {
    const hash = await hashLocalPassword('a strong local password')
    expect(hash).not.toContain('a strong local password')
    expect(await checkLocalPassword('a strong local password', hash)).toBe(true)
    expect(await checkLocalPassword('incorrect', hash)).toBe(false)
    expect(await checkLocalPassword('incorrect', 'broken')).toBe(false)
    await expect(hashLocalPassword('short')).rejects.toThrow(/12/)
  })
  it('signs sessions and resolves current database permissions and modules', async () => {
    const session = await createLocalSession('user_local', 'org_local')
    expect(session).not.toBeNull()
    expect(
      await identityLocal.verifySessionToken(session!.token)
    ).toMatchObject({ userId: 'user_local', organizationId: 'org_local' })
    expect(
      await identityLocal.resolveSessionAccess({
        token: session!.token,
        userId: 'user_local',
        organizationId: 'org_local',
      })
    ).toEqual({
      status: 'ok',
      access: {
        userId: 'user_local',
        organizationId: 'org_local',
        appId: 'projects-local',
        membershipId: 'mem_local',
        organizationRole: 'admin',
        memberType: 'member',
        permissions: ['projects.read'],
        modules: ['projects'],
      },
    })
    expect(
      await identityLocal.resolveSessionAccess({
        token: session!.token,
        userId: 'other',
        organizationId: 'org_local',
      })
    ).toEqual({ status: 'denied' })
    expect(
      await identityLocal.verifySessionToken(`${session!.token}tampered`)
    ).toBeNull()
  })
  it('rejects revoked, expired, disabled and cross-subject sessions', async () => {
    const session = await createLocalSession('user_local', 'org_local')
    const row = await repository.session()
    for (const override of [
      { revokedAt: new Date() },
      { expiresAt: new Date(0) },
      { userId: 'other' },
      { organizationId: 'other' },
      { user: { active: false } },
      { organization: { active: false } },
    ]) {
      repository.session.mockResolvedValue({ ...row, ...override })
      expect(await identityLocal.verifySessionToken(session!.token)).toBeNull()
    }
    repository.session.mockResolvedValue(row)
    repository.membership.mockResolvedValue({ ...member(), active: false })
    expect(await identityLocal.verifySessionToken(session!.token)).toBeNull()
    expect(await createLocalSession('user_local', 'org_local')).toBeNull()
    vi.advanceTimersByTime(9 * 3600 * 1000)
    expect(await identityLocal.verifySessionToken(session!.token)).toBeNull()
  })
  it('requires a configured signing secret', async () => {
    vi.stubEnv('LOCAL_AUTH_SECRET', 'weak')
    await expect(createLocalSession('user_local', 'org_local')).rejects.toThrow(
      'LOCAL_AUTH_SECRET'
    )
  })
  it('logs in only with a valid password and active membership', async () => {
    repository.userByEmail.mockResolvedValue({
      ...member().user,
      passwordHash: await hashLocalPassword('a strong local password'),
    })
    expect(
      await loginLocal('ADMIN@example.org', 'incorrect', 'org_local')
    ).toBeNull()
    expect(
      await loginLocal(
        'ADMIN@example.org',
        'a strong local password',
        'org_local'
      )
    ).toHaveProperty('token')
    expect(repository.userByEmail).toHaveBeenCalledWith('admin@example.org')
    repository.userByEmail.mockResolvedValue(null)
    expect(
      await loginLocal('missing@example.org', 'incorrect', 'org_local')
    ).toBeNull()
  })
  it('implements SDK directory and entitlement reads without network access', async () => {
    const platform = identityLocal.createPlatformClient({
      credential: identityLocal.serviceCredential(),
    })
    expect(
      (await platform.users.retrieve({ id: 'user_local' })).data?.email
    ).toBe('admin@example.org')
    expect(
      (await platform.memberships.list({ organizationId: 'org_local' })).data
        ?.data
    ).toHaveLength(1)
    expect(
      (await platform.features.evaluate({ organizationId: 'org_local' })).data
        ?.data[0]?.enabled
    ).toBe(true)
    const workspace = identityLocal.createWorkspaceClient({
      credential: identityLocal.serviceCredential(),
    })
    expect(
      (
        await workspace.apps.entitlements.retrieve({
          organizationId: 'org_local',
          appSlug: '876-projects',
        })
      ).data?.app_id
    ).toBe('projects-local')
    expect(
      (await workspace.modules.entitlements.list('org_local', 'projects-local'))
        .data?.data[0]?.key
    ).toBe('projects')
    expect(
      (
        await workspace.apps.resourceEntitlements.retrieve({
          organizationId: 'org_local',
          appSlug: '876-projects',
        })
      ).data?.entitlements['teams.max']
    ).toBeNull()
    expect(await identityLocal.loadCoreTeamPeople('org_local')).toEqual([
      expect.objectContaining({
        membershipId: 'mem_local',
        projectsAccess: true,
      }),
    ])
    expect(
      await identityLocal.isWorkspaceMember('org_local', 'user_local')
    ).toBe(true)
    expect(await entitlementsLocal.resolveModules('org_local')).toEqual([
      'projects',
    ])
    expect(
      await identityLocal.coreTeamGet('/memberships', 'org_local')
    ).toMatchObject({ data: [expect.objectContaining({ id: 'mem_local' })] })
    expect(await identityLocal.serviceCredential().headersFor('core')).toEqual({
      data: {},
      error: null,
    })
    expect(fetch).not.toHaveBeenCalled()
  })
})
