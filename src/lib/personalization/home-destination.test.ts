import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  preference: vi.fn(),
  views: vi.fn(),
  access: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    preferences: { retrieve: mocks.preference },
    listViews: { list: mocks.views },
  },
}))
vi.mock('@/lib/auth/access-context', () => ({
  resolveAccessContext: mocks.access,
  canAccess: (context: { permissions: string[] }, key: string) =>
    context.permissions.includes(key),
  canAccessModule: (context: { permissions: string[] }, key: string) =>
    context.permissions.includes(key),
}))
import { preferredHomeHref } from './home-destination'

const viewer = { orgId: 'org_1', userId: 'usr_1' }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.access.mockResolvedValue({
    status: 'ok',
    context: { permissions: ['issues', 'issues.view'] },
  })
  mocks.views.mockResolvedValue({
    data: { data: [{ id: 'view_1', name: 'My queue' }] },
  })
})

describe('sign-in destinations', () => {
  it('records lookup in the authenticated user and tenant scope and validates the saved view', async () => {
    mocks.preference.mockResolvedValue({ data: { value: 'saved:view_1' } })
    expect(await preferredHomeHref(viewer)).toBe('/issues?view=saved%3Aview_1')
    expect(mocks.preference).toHaveBeenCalledWith(
      'org_1',
      'navigation.homeDestination',
      { userId: 'usr_1' },
      expect.anything()
    )
    expect(mocks.views).toHaveBeenCalledWith('org_1', {
      resource: 'projects.issues',
      actorUserId: 'usr_1',
      actorPermissions: [],
      actorRoleKeys: expect.any(Array),
    })
    mocks.views.mockResolvedValue({ data: { data: [] } })
    expect(await preferredHomeHref(viewer)).toBe('/')
  })

  it('does not fetch saved views when the viewer cannot see Issues', async () => {
    mocks.preference.mockResolvedValue({ data: { value: 'saved:view_1' } })
    mocks.access.mockResolvedValue({
      status: 'ok',
      context: { permissions: ['projects.view'] },
    })
    expect(await preferredHomeHref(viewer)).toBe('/')
    expect(mocks.views).not.toHaveBeenCalled()
    mocks.preference.mockResolvedValue({ data: { value: 'my-work' } })
    expect(await preferredHomeHref(viewer)).toBe('/my-work')
  })

  it('defaults to Home for malformed or unavailable preferences', async () => {
    mocks.preference.mockResolvedValue({ data: { value: '//other.example' } })
    expect(await preferredHomeHref(viewer)).toBe('/')
    mocks.preference.mockRejectedValue(new Error('Unavailable'))
    expect(await preferredHomeHref(viewer)).toBe('/')
    expect(mocks.access).not.toHaveBeenCalled()
  })
})
