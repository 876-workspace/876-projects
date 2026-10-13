import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ access: vi.fn(), list: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { tasks: { list: mocks.list } } },
}))
const { GET } = await import('./route')
const context = { params: Promise.resolve({ runId: 'run_1' }) }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ orgId: 'org_1', response: null })
  mocks.list.mockResolvedValue({
    data: {
      object: 'list',
      data: [],
      has_more: false,
      total_count: 0,
      url: '/tasks',
    },
    error: null,
  })
})
it('authorizes and delegates the complete checklist to the owning typed client', async () => {
  const request = new Request('http://localhost/api/delivery/runs/run_1/tasks')
  const response = await GET(request, context)
  expect(response.status).toBe(200)
  expect(mocks.access).toHaveBeenCalledWith({
    module: 'delivery',
    permission: 'delivery.view',
  })
  expect(mocks.list).toHaveBeenCalledWith('org_1', 'run_1', {
    signal: request.signal,
  })
  expect(response.headers.get('cache-control')).toBe('private, no-store')
})
it('does not read Tasks when access is denied', async () => {
  mocks.access.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  })
  expect(
    (await GET(new Request('http://localhost/tasks'), context)).status
  ).toBe(403)
  expect(mocks.list).not.toHaveBeenCalled()
})
it('preserves a missing Run as 404', async () => {
  mocks.list.mockResolvedValue({
    data: null,
    error: { code: 'projects/run-not-found', message: 'Missing run.' },
  })
  expect(
    (await GET(new Request('http://localhost/tasks'), context)).status
  ).toBe(404)
})
