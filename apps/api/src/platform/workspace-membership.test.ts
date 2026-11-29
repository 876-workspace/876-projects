import { beforeEach, expect, it, vi } from 'vitest'

const list = vi.hoisted(() => vi.fn())
vi.unmock('./workspace-membership.js')
vi.mock('../providers/index.js', () => ({
  providers: {
    identity: { createPlatformClient: () => ({ memberships: { list } }) },
  },
  setProvidersForTest: vi.fn(),
}))
vi.mock('./service-credential.js', () => ({ serviceCredential: () => ({}) }))
const { isWorkspaceAdmin, isWorkspaceMember, clearWorkspaceMembershipCache } =
  await import('./workspace-membership.js')

beforeEach(() => {
  vi.resetAllMocks()
  vi.useRealTimers()
  clearWorkspaceMembershipCache()
})

const membership = (status: string) => ({
  data: {
    data: [{ organization_id: 'org', user_id: 'user', status, role: 'staff' }],
  },
  error: null,
})

it('caches members for five minutes', async () => {
  vi.useFakeTimers()
  list.mockResolvedValue(membership('active'))
  expect(await isWorkspaceMember('org', 'user')).toBe(true)
  expect(await isWorkspaceMember('org', 'user')).toBe(true)
  expect(list).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(5 * 60_000 + 1)
  list.mockResolvedValue(membership('suspended'))
  expect(await isWorkspaceMember('org', 'user')).toBe(false)
  expect(list).toHaveBeenCalledTimes(2)
})

it('caches non-members for thirty seconds', async () => {
  vi.useFakeTimers()
  list.mockResolvedValue(membership('suspended'))
  expect(await isWorkspaceMember('org', 'user')).toBe(false)
  vi.advanceTimersByTime(29_000)
  expect(await isWorkspaceMember('org', 'user')).toBe(false)
  expect(list).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(2_000)
  list.mockResolvedValue(membership('active'))
  expect(await isWorkspaceMember('org', 'user')).toBe(true)
  expect(list).toHaveBeenCalledTimes(2)
})

it('never caches Core errors', async () => {
  list.mockResolvedValueOnce({ data: null, error: { code: 'unavailable' } })
  expect(await isWorkspaceMember('org', 'user')).toBeNull()
  list.mockRejectedValueOnce(new Error('down'))
  expect(await isWorkspaceMember('org', 'user')).toBeNull()
  list.mockResolvedValue(membership('active'))
  expect(await isWorkspaceMember('org', 'user')).toBe(true)
  expect(list).toHaveBeenCalledTimes(3)
})

it('uses only the current active Core membership for administrator authority', async () => {
  list.mockResolvedValue({
    data: {
      data: [
        {
          organization_id: 'org',
          user_id: 'user',
          status: 'active',
          role: 'admin',
        },
      ],
    },
    error: null,
  })
  expect(await isWorkspaceAdmin('org', 'user')).toBe(true)
  expect(await isWorkspaceAdmin('other', 'user')).toBe(false)
  list.mockResolvedValue({
    data: {
      data: [
        {
          organization_id: 'org',
          user_id: 'user',
          status: 'suspended',
          role: 'admin',
        },
      ],
    },
    error: null,
  })
  expect(await isWorkspaceAdmin('org', 'user')).toBe(false)
  list.mockResolvedValue({
    data: {
      data: [
        {
          organization_id: 'org',
          user_id: 'user',
          status: 'active',
          role: 'staff',
        },
      ],
    },
    error: null,
  })
  expect(await isWorkspaceAdmin('org', 'user')).toBe(false)
  list.mockResolvedValue({ data: null, error: { code: 'unavailable' } })
  expect(await isWorkspaceAdmin('org', 'user')).toBeNull()
})
