import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), propose: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { docs: { proposeDecision: mocks.propose } },
}))

const { POST } = await import('./route.js')
const context = {
  params: Promise.resolve({ projectId: 'prj_1', itemId: 'item_1' }),
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ response: null, orgId: 'org_1' })
})

describe('POST propose a decision', () => {
  it('requires Decision access and proposes once', async () => {
    mocks.propose.mockResolvedValue({
      data: { decisionId: 'dec_1', created: true },
      error: null,
    })
    const response = await POST(
      new Request('http://localhost/x', { method: 'POST' }),
      context
    )
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'issues.edit',
    })
    expect(mocks.propose).toHaveBeenCalledTimes(1)
    expect(mocks.propose.mock.calls[0]!.slice(0, 3)).toEqual([
      'org_1',
      'prj_1',
      'item_1',
    ])
    expect(response.status).toBe(200)
  })

  it('returns the API error with its status', async () => {
    mocks.propose.mockResolvedValue({
      data: null,
      error: { code: 'projects/invalid-request', message: 'No.' },
    })
    const response = await POST(
      new Request('http://localhost/x', { method: 'POST' }),
      context
    )
    expect(response.status).toBe(422)
  })
})
