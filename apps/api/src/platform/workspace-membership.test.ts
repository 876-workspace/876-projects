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
const { isWorkspaceAdmin } = await import('./workspace-membership.js')

beforeEach(() => vi.resetAllMocks())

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
