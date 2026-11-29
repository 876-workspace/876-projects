import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const requireApiAccess = vi.fn()
const byProjectNumber = vi.fn()
const retrieve = vi.fn()
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: (...args: unknown[]) => requireApiAccess(...args),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      decisions: {
        byProjectNumber: (...a: unknown[]) => byProjectNumber(...a),
        retrieve: (...a: unknown[]) => retrieve(...a),
      },
    },
  },
}))

import { GET } from './route'

const get = (query: string) =>
  GET(new Request(`http://x/api/decisions/resolve?${query}`))

const decision = {
  id: 'dec_1',
  displayId: '#0008',
  planKey: 'PLAN',
  title: 'Use queues',
  status: 'superseded',
  projectId: 'prj_1',
  supersededById: 'dec_2',
  bodyMarkdown: 'x'.repeat(500),
}

afterEach(() => vi.clearAllMocks())

describe('GET /api/decisions/resolve', () => {
  it('returns the access response when access is denied', async () => {
    requireApiAccess.mockResolvedValue({
      response: Response.json({ error: 'Forbidden.' }, { status: 403 }),
    })
    const response = await get('number=8&projectId=prj_1')
    expect(response.status).toBe(403)
    expect(requireApiAccess).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'projects.view',
    })
    expect(byProjectNumber).not.toHaveBeenCalled()
  })

  it('resolves a decision with an excerpt and successor', async () => {
    requireApiAccess.mockResolvedValue({ response: null, orgId: 'org_1' })
    byProjectNumber.mockResolvedValue({ data: decision, error: null })
    retrieve.mockResolvedValue({ data: { displayId: '#0009' }, error: null })
    const response = await get('planKey=plan&number=8&projectId=prj_1')
    expect(response.status).toBe(200)
    const { data } = await response.json()
    expect(byProjectNumber).toHaveBeenCalledWith('org_1', 'prj_1', 8, { legacyPlanKey: 'plan' })
    expect(data.bodyMarkdown).toHaveLength(400)
    expect(data.supersededBy).toEqual({ displayId: '#0009' })
    expect(data.href).toBe('/projects/prj_1/decisions/dec_1')
  })

  it('returns 404 for an unknown number', async () => {
    requireApiAccess.mockResolvedValue({ response: null, orgId: 'org_1' })
    byProjectNumber.mockResolvedValue({ data: null, error: { code: 'projects/decision-not-found' } })
    const response = await get('number=99&projectId=prj_1')
    expect(response.status).toBe(404)
    expect(byProjectNumber).toHaveBeenCalledWith('org_1', 'prj_1', 99, undefined)
  })

  it('opens project Decisions that do not belong to a plan', async () => {
    requireApiAccess.mockResolvedValue({ response: null, orgId: 'org_1' })
    byProjectNumber.mockResolvedValue({ data: { ...decision, planKey: null, supersededById: null }, error: null })
    const response = await get('number=0008&projectId=prj_1')
    expect(response.status).toBe(200)
    expect(byProjectNumber).toHaveBeenCalledWith('org_1', 'prj_1', 8, undefined)
  })
})
