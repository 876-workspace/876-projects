import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), retrieve: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { fleet: { retrieve: mocks.retrieve } } },
}))
const { GET } = await import('./route.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ orgId: 'org_session', response: null })
  mocks.retrieve.mockResolvedValue({
    data: { object: 'fleet', machines: [], accounts: [] },
    error: null,
  })
})

it('reads the fleet for the authenticated organization only', async () => {
  const response = await GET(
    new Request('http://localhost/api/delivery/fleet?machine=m1')
  )
  expect(response.status).toBe(200)
  expect(mocks.access).toHaveBeenCalledWith({
    module: 'delivery',
    permission: 'delivery.view',
    feature: 'projects-agents',
  })
  expect(mocks.retrieve).toHaveBeenCalledWith(
    'org_session',
    expect.objectContaining({ machine: 'm1' })
  )
  expect(response.headers.get('cache-control')).toBe('private, no-store')
})

it('does not let a caller name another organization', async () => {
  const response = await GET(
    new Request('http://localhost/api/delivery/fleet?organizationId=org_other')
  )
  expect(response.status).toBe(422)
  expect(mocks.retrieve).not.toHaveBeenCalled()
})

it('denies the read before calling the service', async () => {
  mocks.access.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  })
  expect(
    (await GET(new Request('http://localhost/api/delivery/fleet'))).status
  ).toBe(403)
  expect(mocks.retrieve).not.toHaveBeenCalled()
})

it('maps a service failure to its status', async () => {
  mocks.retrieve.mockResolvedValue({
    data: null,
    error: { code: 'projects/invalid-request', message: 'Machine not found.' },
  })
  const response = await GET(
    new Request('http://localhost/api/delivery/fleet?machine=gone')
  )
  expect(response.status).toBeGreaterThanOrEqual(400)
})
