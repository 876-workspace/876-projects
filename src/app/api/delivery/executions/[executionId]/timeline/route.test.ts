import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ access: vi.fn(), timeline: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { runtime: { timeline: mocks.timeline } },
}))
const { GET } = await import('./route.js')
const context = { params: Promise.resolve({ executionId: 'exec_1' }) }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ orgId: 'org_session', response: null })
  mocks.timeline.mockResolvedValue({
    data: { entries: [], hasMore: false },
    error: null,
  })
})
it('scopes cursor reads to the authenticated organization', async () => {
  const response = await GET(
    new Request(
      'http://localhost/api/delivery/executions/exec_1/timeline?cursor=10%3Aitem_1&organizationId=org_attacker'
    ),
    context
  )
  expect(response.status).toBe(200)
  expect(mocks.access).toHaveBeenCalledWith({
    module: 'delivery',
    permission: 'delivery.view',
  })
  expect(mocks.timeline).toHaveBeenCalledWith('org_session', 'exec_1', {
    cursor: '10:item_1',
    limit: 200,
  })
  expect(response.headers.get('cache-control')).toBe('private, no-store')
})
it('denies history reads before calling the service', async () => {
  mocks.access.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  })
  expect(
    (await GET(new Request('http://localhost/timeline'), context)).status
  ).toBe(403)
  expect(mocks.timeline).not.toHaveBeenCalled()
})
