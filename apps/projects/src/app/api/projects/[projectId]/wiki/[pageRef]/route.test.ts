import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ auth: vi.fn(), retrieve: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { wiki: { retrieve: mocks.retrieve } },
}))
const { GET } = await import('./route')
const context = {
  params: Promise.resolve({ projectId: 'prj_1', pageRef: 'plan' }),
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ response: null, orgId: 'org_session' })
})
describe('lazy artifact read', () => {
  it('checks read permission before loading content', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect(
      (await GET(new Request('http://localhost/api/artifact'), context)).status
    ).toBe(403)
    expect(mocks.retrieve).not.toHaveBeenCalled()
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
  })
  it('uses the authenticated organization and propagates cancellation', async () => {
    mocks.retrieve.mockResolvedValue({
      data: { id: 'artifact_1' },
      error: null,
    })
    const request = new Request('http://localhost/api/artifact?orgId=foreign')
    const response = await GET(request, context)
    expect(response.status).toBe(200)
    expect(mocks.retrieve).toHaveBeenCalledWith(
      'org_session',
      'prj_1',
      'plan',
      { signal: request.signal }
    )
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toMatchObject({ data: { id: 'artifact_1' } })
  })
})
