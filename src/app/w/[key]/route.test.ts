import { beforeEach, describe, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ context: vi.fn(), resolve: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/context', () => ({
  getProjectsContextResult: mock.context,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { tenants: { resolveWorkspaceLink: mock.resolve } },
}))
import { GET } from './route.js'

const ask = (key: string) =>
  GET(new Request('https://projects.test/w/link'), {
    params: Promise.resolve({ key }),
  })

beforeEach(() => {
  vi.resetAllMocks()
  mock.context.mockResolvedValue({
    status: 'ok',
    context: { orgId: 'org', accessStatus: 'active' },
  })
})

describe('Workspace entry redirects', () => {
  it('uses a non-cacheable redirect directly to the current key', async () => {
    mock.resolve.mockResolvedValue({
      data: { canonicalKey: 'current' },
      error: null,
    })
    const old = await ask('old')
    expect(old.status).toBe(307)
    expect(old.headers.get('location')).toBe('/w/current')
    expect(old.headers.get('cache-control')).toBe('private, no-store')
    expect((await ask('current')).headers.get('location')).toBe('/')
    expect(mock.resolve.mock.calls).toEqual([
      ['org', 'old'],
      ['org', 'current'],
    ])
  })
  it('keeps login return on the same signed workspace route', async () => {
    mock.context.mockResolvedValue({ status: 'signed-out' })
    expect((await ask('studio')).headers.get('location')).toBe(
      '/login?returnTo=%2Fw%2Fstudio'
    )
    expect((await ask('//external.test')).status).toBe(404)
    expect(mock.resolve).not.toHaveBeenCalled()
  })
  it('never shows a redirect or tenant when the key is not in the current workspace', async () => {
    mock.resolve.mockResolvedValue({
      data: null,
      error: { code: 'projects/not-found' },
    })
    const result = await ask('foreign')
    expect(result.status).toBe(404)
    expect(result.headers.has('location')).toBe(false)
  })
})
