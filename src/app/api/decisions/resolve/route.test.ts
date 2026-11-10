import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const requireApiAccess = vi.fn()
const listForProject = vi.fn()
const byNumber = vi.fn()
const retrieve = vi.fn()
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: (...args: unknown[]) => requireApiAccess(...args),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      decisions: {
        listForProject: (...a: unknown[]) => listForProject(...a),
        byNumber: (...a: unknown[]) => byNumber(...a),
        retrieve: (...a: unknown[]) => retrieve(...a),
      },
    },
  },
}))

import { GET } from './route'

const get = (query: string) =>
  GET(new Request(`http://x/api/decisions/resolve?${query}`))

const item = { number: 8, planId: 'pl_1', planKey: 'PLAN' }
const decision = {
  id: 'dec_1',
  displayId: 'D08',
  planKey: 'PLAN',
  title: 'Use queues',
  status: 'superseded',
  projectId: 'prj_1',
  supersededById: 'dec_2',
  decisionMarkdown: 'x'.repeat(500),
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
    expect(listForProject).not.toHaveBeenCalled()
  })

  it('resolves a decision with an excerpt and successor', async () => {
    requireApiAccess.mockResolvedValue({ response: null, orgId: 'org_1' })
    listForProject.mockResolvedValue({ data: { data: [item] }, error: null })
    byNumber.mockResolvedValue({ data: decision, error: null })
    retrieve.mockResolvedValue({ data: { displayId: 'D09' }, error: null })
    const response = await get('planKey=plan&number=8&projectId=prj_1')
    expect(response.status).toBe(200)
    const { data } = await response.json()
    expect(byNumber).toHaveBeenCalledWith('org_1', 'pl_1', 8)
    expect(data.decisionMarkdown).toHaveLength(400)
    expect(data.supersededBy).toEqual({ displayId: 'D09' })
    expect(data.href).toBe('/projects/prj_1/decisions/dec_1')
  })

  it('returns 404 for an unknown number', async () => {
    requireApiAccess.mockResolvedValue({ response: null, orgId: 'org_1' })
    listForProject.mockResolvedValue({ data: { data: [item] }, error: null })
    const response = await get('number=99&projectId=prj_1')
    expect(response.status).toBe(404)
    expect(byNumber).not.toHaveBeenCalled()
  })
})
