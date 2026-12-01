import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), board: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { machines: { executionBoard: mocks.board } } },
}))
const { GET } = await import('./route.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ orgId: 'org_session', response: null })
  mocks.board.mockResolvedValue({ data: { machines: [] }, error: null })
})

it('reads the board for the authenticated organization only', async () => {
  const response = await GET(
    new Request('http://localhost/api/delivery/fleet/board')
  )
  expect(response.status).toBe(200)
  expect(mocks.board).toHaveBeenCalledWith(
    'org_session',
    expect.any(Object)
  )
  expect(response.headers.get('cache-control')).toBe('private, no-store')
})

it('denies the read before calling the service', async () => {
  mocks.access.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  })
  expect(
    (await GET(new Request('http://localhost/api/delivery/fleet/board'))).status
  ).toBe(403)
  expect(mocks.board).not.toHaveBeenCalled()
})
