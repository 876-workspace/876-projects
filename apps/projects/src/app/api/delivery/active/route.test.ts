import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ auth: vi.fn(), list: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { active: { list: mocks.list } } },
}))
const { GET } = await import('./route')
beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ response: null, orgId: 'org_session' })
})
describe('active work route', () => {
  it('does not reach the service when authorization fails', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect(
      (await GET(new Request('http://localhost/api/delivery/active'))).status
    ).toBe(403)
    expect(mocks.list).not.toHaveBeenCalled()
  })
  it('validates limits and rejects caller-selected organizations', async () => {
    for (const query of ['limit=101', 'limit=0', 'limit=abc', 'orgId=foreign'])
      expect(
        (
          await GET(
            new Request(`http://localhost/api/delivery/active?${query}`)
          )
        ).status
      ).toBe(422)
    expect(mocks.list).not.toHaveBeenCalled()
  })
  it('scopes a bounded read to the signed-in organization without caching', async () => {
    const data = {
      object: 'list',
      data: [],
      has_more: false,
      total_count: null,
      url: '/delivery/active',
    }
    mocks.list.mockResolvedValue({ data, error: null })
    const response = await GET(
      new Request('http://localhost/api/delivery/active?limit=25')
    )
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.view',
    })
    expect(mocks.list).toHaveBeenCalledWith('org_session', {
      limit: 25,
      liveOnly: false,
      startingAfter: undefined,
    })
    expect(await response.json()).toMatchObject({ data })
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })
  it('accepts a bounded live-only projection for Home polling', async () => {
    mocks.list.mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: null,
        url: '/delivery/active',
      },
      error: null,
    })
    await GET(
      new Request('http://localhost/api/delivery/active?limit=25&liveOnly=true')
    )
    expect(mocks.list).toHaveBeenCalledWith('org_session', {
      limit: 25,
      liveOnly: true,
      startingAfter: undefined,
    })
  })
  it('passes a bounded pagination cursor through to the active-work service', async () => {
    mocks.list.mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: null,
        url: '/delivery/active',
      },
      error: null,
    })
    await GET(
      new Request(
        'http://localhost/api/delivery/active?limit=25&starting_after=iss_123'
      )
    )
    expect(mocks.list).toHaveBeenCalledWith('org_session', {
      limit: 25,
      liveOnly: false,
      startingAfter: 'iss_123',
    })
  })
})
