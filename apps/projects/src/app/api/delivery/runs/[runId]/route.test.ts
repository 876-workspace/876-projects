import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), retrieve: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { runs: { retrieve: mocks.retrieve } } },
}))
const { GET } = await import('./route')
const context = { params: Promise.resolve({ runId: 'run_1' }) }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.retrieve.mockResolvedValue({
    data: { object: 'projects.implementation-run', id: 'run_1' },
    error: null,
  })
})
describe('GET /api/delivery/runs/[runId]', () => {
  it('retrieves the run', async () => {
    const response = await GET(
      new Request('http://localhost/api/delivery/runs/run_1'),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.retrieve).toHaveBeenCalledWith('org_1', 'run_1')
    expect(await response.json()).toMatchObject({ data: { id: 'run_1' } })
  })
  it('maps a missing run to 404', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/implementation-run-not-found',
        message: 'Missing.',
      },
    })
    const response = await GET(
      new Request('http://localhost/api/delivery/runs/run_missing'),
      { params: Promise.resolve({ runId: 'run_missing' }) }
    )
    expect(response.status).toBe(404)
  })
})
