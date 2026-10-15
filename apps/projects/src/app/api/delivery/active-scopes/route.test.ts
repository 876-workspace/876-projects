import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ auth: vi.fn(), scopes: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { active: { scopes: mocks.scopes } } },
}))

const { GET } = await import('./route')
const { LIVE_DELIVERY_FLAG } = await import('@/lib/features')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ response: null, orgId: 'org_session' })
})

describe('GET /api/delivery/active-scopes', () => {
  it('does not reach the service when delivery access is denied', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    const response = await GET(
      new Request('http://localhost/api/delivery/active-scopes')
    )
    expect(response.status).toBe(403)
    expect(mocks.scopes).not.toHaveBeenCalled()
  })

  it('rejects invalid limits and caller-selected organization parameters', async () => {
    for (const query of [
      'limit=101',
      'limit=0',
      'limit=abc',
      'orgId=foreign',
    ]) {
      const response = await GET(
        new Request(`http://localhost/api/delivery/active-scopes?${query}`)
      )
      expect(response.status).toBe(422)
    }
    expect(mocks.scopes).not.toHaveBeenCalled()
  })

  it('returns the bounded typed projection for the authenticated organization', async () => {
    const data = {
      object: 'list',
      data: [],
      has_more: false,
      total_count: 0,
      url: '/delivery/active-scopes',
    }
    mocks.scopes.mockResolvedValue({ data, error: null })
    const response = await GET(
      new Request('http://localhost/api/delivery/active-scopes?limit=25')
    )

    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.view',
      feature: LIVE_DELIVERY_FLAG,
    })
    expect(mocks.scopes).toHaveBeenCalledWith(
      'org_session',
      { limit: 25, includeAttention: false, liveDelivery: true },
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(await response.json()).toMatchObject({ data })
    expect(response.headers.get('cache-control')).toBe('private, no-cache')
    const unchanged = await GET(
      new Request('http://localhost/api/delivery/active-scopes?limit=25', {
        headers: { 'if-none-match': response.headers.get('etag')! },
      })
    )
    expect(unchanged.status).toBe(304)
  })

  it('uses projection time for both 200 and 304 without invalidating the ETag every second', async () => {
    const data = {
      object: 'list',
      data: [],
      has_more: false,
      total_count: 0,
      url: '/delivery/active-scopes',
      generatedAt: 1000,
    }
    mocks.scopes
      .mockResolvedValueOnce({ data, error: null })
      .mockResolvedValueOnce({
        data: { ...data, generatedAt: 1010 },
        error: null,
      })
    const first = await GET(
      new Request('http://localhost/api/delivery/active-scopes')
    )
    const payload = await first.json()
    expect(payload.meta.generatedAt).toBe(1000)
    expect(payload.data).not.toHaveProperty('generatedAt')
    expect(first.headers.get('x-server-time')).toBe('1000')
    const second = await GET(
      new Request('http://localhost/api/delivery/active-scopes', {
        headers: { 'if-none-match': first.headers.get('etag')! },
      })
    )
    expect(second.status).toBe(304)
    expect(second.headers.get('x-server-time')).toBe('1010')
  })
})
