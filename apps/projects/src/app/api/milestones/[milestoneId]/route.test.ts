import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), retrieve: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { milestones: { retrieve: mocks.retrieve } },
}))
const { GET } = await import('./route')
const context = { params: Promise.resolve({ milestoneId: 'ms_1' }) }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.retrieve.mockResolvedValue({
    data: { object: 'projects.milestone', id: 'ms_1', name: 'Auth' },
    error: null,
  })
})
describe('GET /api/milestones/[milestoneId]', () => {
  it('retrieves the milestone', async () => {
    const response = await GET(
      new Request('http://localhost/api/milestones/ms_1'),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.retrieve).toHaveBeenCalledWith('org_1', 'ms_1')
    expect(await response.json()).toMatchObject({
      data: { id: 'ms_1', name: 'Auth' },
    })
  })
  it('maps a missing milestone to 404', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: { code: 'projects/milestone-not-found', message: 'Missing.' },
    })
    const response = await GET(
      new Request('http://localhost/api/milestones/ms_missing'),
      { params: Promise.resolve({ milestoneId: 'ms_missing' }) }
    )
    expect(response.status).toBe(404)
  })
})
