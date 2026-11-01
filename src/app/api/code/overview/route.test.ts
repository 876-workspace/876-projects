import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getOverview: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    code: {
      getOverview: mocks.getOverview,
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
  mocks.getOverview.mockResolvedValue({
    data: { object: 'github-overview' },
    error: null,
  })
})

describe('GET /api/code/overview', () => {
  it('requires projects.view permission on integrations module', async () => {
    await GET()

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'integrations',
      permission: 'projects.view',
    })
  })

  it('rejects forbidden requests', async () => {
    mocks.requireAccess.mockResolvedValueOnce({
      response: new Response(JSON.stringify({ error: 'forbidden' }), {
        status: 403,
      }),
      orgId: '',
      userId: '',
    })

    const res = await GET()
    expect(res.status).toBe(403)
    expect(mocks.getOverview).not.toHaveBeenCalled()
  })

  it('queries overview with tenant isolation', async () => {
    const res = await GET()
    expect(res.status).toBe(200)
    expect(mocks.getOverview).toHaveBeenCalledWith('org_1')
    const json = await res.json()
    expect(json.data.object).toBe('github-overview')
  })
})
