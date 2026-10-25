import { beforeEach, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ access: vi.fn(), list: vi.fn() }))
vi.mock('@/lib/portal-access', () => ({ resolvePortalApiAccess: mock.access }))
vi.mock('@/lib/clients/portal', () => ({
  getPortalClient: () => ({ listDiscussions: mock.list }),
}))
import { GET } from './route.js'
const context = { params: Promise.resolve({ projectId: 'prj_1' }) }
beforeEach(() => {
  vi.clearAllMocks()
  mock.access.mockResolvedValue({
    access: { orgId: 'org_1', userId: 'usr_client' },
  })
})
it('denies page reads after a grant is revoked', async () => {
  mock.access.mockResolvedValue({
    response: new Response(null, { status: 404 }),
  })
  const result = await GET(
    new Request(
      'http://localhost/api/portal/prj_1/discussions?startingAfter=post_25'
    ),
    context
  )
  expect(result.status).toBe(404)
  expect(mock.list).not.toHaveBeenCalled()
})
it('delegates the cursor and fixed page limit to the portal client', async () => {
  mock.list.mockResolvedValue({
    data: { data: [{ id: 'post_26' }], has_more: false },
    error: null,
  })
  const result = await GET(
    new Request(
      'http://localhost/api/portal/prj_1/discussions?startingAfter=post_25'
    ),
    context
  )
  expect(result.status).toBe(200)
  expect(mock.list).toHaveBeenCalledWith('org_1', 'prj_1', {
    limit: 25,
    startingAfter: 'post_25',
  })
})
it('rejects an empty cursor without calling the service', async () => {
  const result = await GET(
    new Request('http://localhost/api/portal/prj_1/discussions?startingAfter='),
    context
  )
  expect(result.status).toBe(422)
  expect(mock.list).not.toHaveBeenCalled()
})
