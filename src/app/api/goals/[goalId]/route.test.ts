import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), retrieve: vi.fn(), update: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { goals: { retrieve: mocks.retrieve, update: mocks.update } },
}))
const { GET, PATCH } = await import('./route.js')
const context = { params: Promise.resolve({ goalId: 'ms_1' }) }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.retrieve.mockResolvedValue({
    data: { object: 'projects.goal', id: 'ms_1', name: 'Auth' },
    error: null,
  })
})

describe('PATCH /api/goals/[goalId]', () => {
  it('forwards a cleared parent along with the goal summary', async () => {
    mocks.update.mockResolvedValue({ data: { id: 'ms_1', parentGoalId: null }, error: null })
    const response = await PATCH(
      new Request('http://localhost/api/goals/ms_1', {
        method: 'PATCH',
        body: JSON.stringify({ parentGoalId: null, summary: 'Launch readiness' }),
      }),
      context
    )

    expect(response.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith('org_1', 'ms_1', {
      parentGoalId: null,
      summary: 'Launch readiness',
      actorUserId: 'usr_1',
    })
  })
})
describe('GET /api/goals/[goalId]', () => {
  it('retrieves the goal', async () => {
    const response = await GET(
      new Request('http://localhost/api/goals/ms_1'),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.retrieve).toHaveBeenCalledWith('org_1', 'ms_1')
    expect(await response.json()).toMatchObject({
      data: { id: 'ms_1', name: 'Auth' },
    })
  })
  it('maps a missing goal to 404', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: { code: 'projects/goal-not-found', message: 'Missing.' },
    })
    const response = await GET(
      new Request('http://localhost/api/goals/ms_missing'),
      { params: Promise.resolve({ goalId: 'ms_missing' }) }
    )
    expect(response.status).toBe(404)
  })
})
