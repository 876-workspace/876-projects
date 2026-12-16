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

it('returns the summary for the authenticated organization', async () => {
  const response = await GET(
    new Request('http://localhost/api/usage/summary?tz=America/New_York')
  )
  expect(response.status).toBe(200)
  const body = await response.json()
  expect(body.data.headline).toBe('No AI accounts connected.')
  expect(mocks.retrieve).toHaveBeenCalledWith(
    'org_session',
    expect.objectContaining({})
  )
  expect(response.headers.get('cache-control')).toBe('no-store')
})

it('marks the full usage page off when its module is off', async () => {
  mocks.access.mockImplementation(async (requirement: { module: string }) =>
    requirement.module === 'usage-dashboards'
      ? { response: Response.json({}, { status: 403 }) }
      : { orgId: 'org_session', response: null }
  )
  const response = await GET(new Request('http://localhost/api/usage/summary'))
  expect(response.status).toBe(200)
  expect((await response.json()).data.allUsage).toBe(false)
})

it('returns the access response when the viewer may not see the fleet', async () => {
  mocks.access.mockResolvedValue({
    orgId: null,
    response: Response.json({ error: 'Forbidden' }, { status: 403 }),
  })
  const response = await GET(new Request('http://localhost/api/usage/summary'))
  expect(response.status).toBe(403)
  expect(mocks.retrieve).not.toHaveBeenCalled()
})

it('rejects an unknown time zone', async () => {
  const response = await GET(
    new Request('http://localhost/api/usage/summary?tz=Mars/Base')
  )
  expect(response.status).toBe(422)
})
