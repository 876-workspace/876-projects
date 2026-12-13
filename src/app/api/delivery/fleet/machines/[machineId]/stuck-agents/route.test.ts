import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), end: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { machines: { endStuckAgents: mocks.end } } },
}))
const { POST } = await import('./route.js')

const context = { params: Promise.resolve({ machineId: 'hz-main' }) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ orgId: 'org_session', response: null })
  mocks.end.mockResolvedValue({ data: { ended: 2 }, error: null })
})

it('ends stuck agents for the session organization with manage access', async () => {
  const response = await POST(
    new Request(
      'http://localhost/api/delivery/fleet/machines/hz-main/stuck-agents',
      {
        method: 'POST',
      }
    ),
    context
  )
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ data: { ended: 2 }, error: null })
  expect(mocks.access).toHaveBeenCalledWith({
    module: 'delivery',
    permission: 'delivery.manage',
    feature: 'projects-agents',
  })
  expect(mocks.end).toHaveBeenCalledWith(
    'org_session',
    'hz-main',
    expect.objectContaining({ signal: expect.anything() })
  )
})

it('denies the write before calling the service', async () => {
  mocks.access.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  })
  const response = await POST(
    new Request('http://localhost/api/x', { method: 'POST' }),
    context
  )
  expect(response.status).toBe(403)
  expect(mocks.end).not.toHaveBeenCalled()
})
