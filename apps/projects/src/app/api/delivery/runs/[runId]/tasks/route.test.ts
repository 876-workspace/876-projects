import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  list: vi.fn(),
  native: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      tasks: { list: mocks.list, listNativeChecklists: mocks.native },
    },
  },
}))
const { GET } = await import('./route')
const context = { params: Promise.resolve({ runId: 'run_1' }) }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ orgId: 'org_1', response: null })
  mocks.native.mockResolvedValue({ data: [], error: null })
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
  expect((await response.json()).data.checklist.source).toBe('agent')
})
it('does not read Tasks when access is denied', async () => {
  mocks.access.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  })
  expect(
    (await GET(new Request('http://localhost/tasks'), context)).status
  ).toBe(403)
  expect(mocks.list).not.toHaveBeenCalled()
  expect(mocks.native).not.toHaveBeenCalled()
})

it('discloses failed native sync reads without losing recorded tasks', async () => {
  mocks.native.mockResolvedValue({
    data: null,
    error: { code: 'projects/not-found', message: 'Unavailable' },
  })
  const response = await GET(new Request('http://localhost/tasks'), context)
  expect(response.status).toBe(200)
  expect((await response.json()).data.checklist).toEqual({
    source: 'unknown',
    syncStatus: 'unavailable',
    lastUpdatedAt: null,
  })
})

it('uses the newest native snapshot and preserves degraded status', async () => {
  mocks.native.mockResolvedValue({
    data: [
      { createdAt: 50, syncStatus: 'synced' },
      { createdAt: 100, syncStatus: 'degraded' },
    ],
    error: null,
  })
  const response = await GET(new Request('http://localhost/tasks'), context)
  expect((await response.json()).data.checklist).toEqual({
    source: 'native',
    syncStatus: 'degraded',
    lastUpdatedAt: 100,
  })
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
