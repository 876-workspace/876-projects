import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  listExecutions: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      executions: {
        list: mocks.listExecutions,
      },
    },
  },
}))

const { GET } = await import('./route.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
  mocks.listExecutions.mockResolvedValue({
    data: [{ id: 'agex_1', role: 'orchestrator', status: 'completed' }],
    error: null,
  })
})

describe('GET /api/delivery/runs/[runId]/executions', () => {
  it('requires projects.view permission', async () => {
    const res = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ runId: 'run_1' }),
    })
    expect(res.status).toBe(200)
    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
    expect(mocks.listExecutions).toHaveBeenCalledWith('org_1', 'run_1')
  })

  it('surfaces access denial', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 403,
      }),
    })
    const res = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ runId: 'run_1' }),
    })
    expect(res.status).toBe(403)
    expect(mocks.listExecutions).not.toHaveBeenCalled()
  })

  it('does not return executions for a Run outside the caller organization', async () => {
    mocks.listExecutions.mockResolvedValue({
      data: null,
      error: { code: 'projects/run-not-found', message: 'Not found' },
    })
    const res = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ runId: 'other_org_run' }),
    })
    expect(mocks.listExecutions).toHaveBeenCalledWith('org_1', 'other_org_run')
    expect(res.status).toBe(404)
    expect((await res.json()).data).toBeNull()
  })
})
