import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ auth: vi.fn(), set: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { preferences: { set: mocks.set } },
}))
import { PATCH, POST } from './route.js'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
  mocks.set.mockResolvedValue({ data: { revision: 1 }, error: null })
})

const origin = 'https://projects.example/api/personal-theme'
const value = { mode: 'custom', base: 'system', accent: '#9A55FF' }

it('stores a normalized preference under the current account, never a caller-provided owner', async () => {
  const response = await PATCH(
    new Request(origin, {
      method: 'PATCH',
      body: JSON.stringify({ workspaceId: 'org_1', revision: 0, value }),
    })
  )
  expect(response.status).toBe(200)
  expect(mocks.set).toHaveBeenCalledWith(
    'org_1',
    'appearance.personalTheme',
    {
      scopeType: 'user',
      scopeId: 'usr_1',
      expectedRevision: 0,
      value: { mode: 'custom', base: 'system', accent: '#9a55ff' },
    },
    { actorUserId: 'usr_1' }
  )
})

it('refuses a stale workspace or CSS injection without writing', async () => {
  const patch = (workspaceId: string, accent: string) =>
    PATCH(
      new Request(origin, {
        method: 'PATCH',
        body: JSON.stringify({
          workspaceId,
          revision: 0,
          value: { ...value, accent },
        }),
      })
    )
  expect((await patch('org_other', '#9a55ff')).status).toBe(409)
  expect((await patch('org_1', 'url(https://example.test)')).status).toBe(400)
  expect(mocks.set).not.toHaveBeenCalled()
})

it('saves theme-only mode with a revision and redirects locally', async () => {
  const response = await POST(
    new Request(origin, {
      method: 'POST',
      body: new URLSearchParams({
        mode: 'dark',
        revision: '0',
        workspaceId: 'org_1',
        accent: '#9a55ff',
      }),
    })
  )
  expect(response.status).toBe(303)
  expect(response.headers.get('location')).toBe(
    'https://projects.example/settings/theme?saved=yes'
  )
  expect(mocks.set.mock.calls[0]?.[2]?.value).toEqual({ mode: 'dark' })
})
