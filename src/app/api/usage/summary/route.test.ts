import type { AccessContext } from '@876/projects/shared/core/access/index'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ resolve: vi.fn(), accounts: vi.fn() }))
// The access rules themselves run: mocking `requireApiAccess` hid a permanent refusal.
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: async () => ({ user: { id: 'usr_1' }, accessToken: 'tok' }),
  isSignedSession: (session: { user: unknown }) => session.user != null,
}))
vi.mock('@/lib/auth/api-context', () => ({
  getProjectsApiContext: async () => ({
    orgId: 'org_session',
    userId: 'usr_1',
  }),
}))
vi.mock('@/lib/auth/access-context', async () => ({
  ...(await vi.importActual<typeof import('@/lib/auth/access-context')>(
    '@/lib/auth/access-context'
  )),
  resolveAccessContext: mocks.resolve,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { fleet: { accounts: mocks.accounts } } },
}))
const { GET } = await import('./route.js')

let context: AccessContext
beforeEach(() => {
  vi.clearAllMocks()
  context = {
    subject: { userId: 'usr_1' },
    modules: ['delivery', 'usage-dashboards'],
    permissions: ['delivery.view'],
    features: ['projects-agents'],
    experiments: {},
  }
  mocks.resolve.mockImplementation(async () => ({ status: 'ok', context }))
  mocks.accounts.mockResolvedValue({ data: { accounts: [] }, error: null })
})

const get = (query = '') =>
  GET(new Request(`http://localhost/api/usage/summary${query}`))

describe('usage summary route', () => {
  it('returns the summary for the authenticated organization', async () => {
    const response = await get('?tz=America/New_York')
    expect(response.status).toBe(200)
    expect((await response.json()).data.headline).toBe(
      'No AI accounts connected.'
    )
    expect(mocks.accounts).toHaveBeenCalledWith(
      'org_session',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('says whether the full usage page is available', async () => {
    expect((await (await get()).json()).data.allUsage).toBe(true)
    context.modules = ['delivery']
    const response = await get()
    expect(response.status).toBe(200)
    expect((await response.json()).data.allUsage).toBe(false)
  })

  it('resolves access once', async () => {
    await get()
    expect(mocks.resolve).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['module', () => (context.modules = ['usage-dashboards'])],
    ['permission', () => (context.permissions = [])],
    ['feature', () => (context.features = [])],
  ])('refuses a viewer without the fleet %s', async (_plane, remove) => {
    remove()
    expect((await get()).status).toBe(403)
    expect(mocks.accounts).not.toHaveBeenCalled()
  })

  it.each(['UTC', 'Asia/Kolkata', 'America/Jamaica'])(
    'accepts the time zone %s',
    async (zone) => {
      expect((await get(`?tz=${zone}`)).status).toBe(200)
    }
  )

  it.each(['Mars/Olympus', 'A'.repeat(65)])(
    'rejects the time zone %s',
    async (zone) => {
      expect((await get(`?tz=${zone}`)).status).toBe(422)
      expect(mocks.accounts).not.toHaveBeenCalled()
    }
  )

  it('passes an owner failure on without caching it', async () => {
    mocks.accounts.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again shortly.' },
    })
    const response = await get()
    expect(response.status).toBeGreaterThanOrEqual(400)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })
})
