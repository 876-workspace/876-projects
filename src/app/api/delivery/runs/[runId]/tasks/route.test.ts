import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  listTasks: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      tasks: {
        list: mocks.listTasks,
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
  mocks.listTasks.mockResolvedValue({
    data: [{ id: 'task_1', title: 'Task 1', status: 'completed' }],
    error: null,
  })
})

describe('GET /api/delivery/runs/[runId]/tasks', () => {
  it('requires projects.view permission', async () => {
    const res = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ runId: 'run_1' }),
    })
    expect(res.status).toBe(200)
    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
    expect(mocks.listTasks).toHaveBeenCalledWith('org_1', 'run_1')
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
    expect(mocks.listTasks).not.toHaveBeenCalled()
  })

  it('does not return tasks for a Run outside the caller organization', async () => {
    mocks.listTasks.mockResolvedValue({
      data: null,
      error: { code: 'projects/run-not-found', message: 'Not found' },
    })
    const res = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ runId: 'other_org_run' }),
    })
    expect(mocks.listTasks).toHaveBeenCalledWith('org_1', 'other_org_run')
    expect(res.status).toBe(404)
    expect((await res.json()).data).toBeNull()
  })
})
