import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ auth: vi.fn(), scopes: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))

const { LIVE_DELIVERY_FLAG } = await import('@/lib/features')
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { active: { scopes: mocks.scopes } } },
}))

const { GET } = await import('./route')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ response: null, orgId: 'org_session' })
  mocks.scopes.mockResolvedValue({
    data: {
      object: 'list',
      data: [],
      has_more: false,
      total_count: 0,
      url: '/delivery/active-scopes',
    },
    error: null,
  })
})

describe('GET /api/delivery/active-scopes/stream', () => {
  it('enforces delivery view access before reading Projects', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    const response = await GET(
      new Request(
        'http://localhost/api/delivery/active-scopes/stream?orgId=foreign'
      )
    )

    expect(response.status).toBe(403)
    expect(mocks.scopes).not.toHaveBeenCalled()
  })

  it('requires the Live rollout flag alongside delivery view access', async () => {
    await GET(new Request('http://localhost/api/delivery/active-scopes/stream'))

    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.view',
      feature: LIVE_DELIVERY_FLAG,
    })
  })

  it('returns a private, non-cacheable event stream and starts with a snapshot', async () => {
    const response = await GET(
      new Request(
        'http://localhost/api/delivery/active-scopes/stream?orgId=foreign'
      )
    )
    expect(response.headers.get('content-type')).toBe(
      'text/event-stream; charset=utf-8'
    )
    expect(response.headers.get('cache-control')).toContain('private')
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.view',
      feature: LIVE_DELIVERY_FLAG,
    })
    expect(mocks.scopes).toHaveBeenCalledWith(
      'org_session',
      { limit: 25 },
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )

    const reader = response.body!.getReader()
    const retry = new TextDecoder().decode((await reader.read()).value)
    const snapshot = new TextDecoder().decode((await reader.read()).value)
    expect(retry).toContain('retry: 1000')
    expect(snapshot).toContain('event: snapshot')
    await reader.cancel()
  })

  it('returns a service error when the initial snapshot cannot be loaded', async () => {
    mocks.scopes.mockResolvedValue({
      data: null,
      error: { code: 'unavailable', message: 'Try again.' },
    })
    const response = await GET(
      new Request('http://localhost/api/delivery/active-scopes/stream')
    )

    expect(response.status).toBeGreaterThanOrEqual(400)
    expect(response.headers.get('content-type')).toContain('application/json')
  })
})
