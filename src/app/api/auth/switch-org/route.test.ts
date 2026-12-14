import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  session: vi.fn(),
  membership: vi.fn(),
  cookie: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: async () => ({ set: m.cookie }) }))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: m.session,
  isSignedSession: (value: unknown) => Boolean(value),
}))
vi.mock('@/lib/clients/platform', () => ({
  getPlatformClient: async () => ({
    memberships: { listRouting: m.membership },
  }),
}))
import { POST } from './route.js'

const switchTo = (organizationId: string) =>
  POST(
    new Request('https://projects.example/api/auth/switch-org', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ organizationId }),
    })
  )
beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'signed-person' } })
  m.membership.mockResolvedValue({
    error: null,
    data: {
      data: [
        {
          status: 'active',
          organization: { id: 'org_visible', status: 'active' },
        },
        {
          status: 'inactive',
          organization: { id: 'org_former', status: 'active' },
        },
        {
          status: 'active',
          organization: { id: 'org_inactive', status: 'inactive' },
        },
      ],
    },
  })
})

it('sets the active cookie only for a verified active membership', async () => {
  expect((await switchTo('org_visible')).status).toBe(200)
  expect(m.membership).toHaveBeenCalledExactlyOnceWith({
    userId: 'signed-person',
    status: 'active',
  })
  expect(m.cookie).toHaveBeenCalledExactlyOnceWith(
    'crm_active_org',
    'org_visible',
    expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/' })
  )
})

it.each(['org_former', 'org_inactive', 'org_unknown'])(
  'cannot switch to %s',
  async (id) => {
    expect((await switchTo(id)).status).toBe(403)
    expect(m.cookie).not.toHaveBeenCalled()
  }
)

it('does not query workspaces for a signed-out caller', async () => {
  m.session.mockResolvedValue(null)
  expect((await switchTo('org_visible')).status).toBe(401)
  expect(m.membership).not.toHaveBeenCalled()
})
