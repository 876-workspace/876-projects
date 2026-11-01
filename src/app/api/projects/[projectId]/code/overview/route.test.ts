import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getProjectOverview: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    code: {
      getProjectCodeOverview: mocks.getProjectOverview,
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
  mocks.getProjectOverview.mockResolvedValue({
    data: { object: 'project-code-overview' },
    error: null,
  })
})

describe('GET /api/projects/[projectId]/code/overview', () => {
  it('requires projects.view permission on projects module', async () => {
    await GET(new Request('http://localhost'), {
      params: Promise.resolve({ projectId: 'prj_1' }),
    })

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
    expect(mocks.getProjectOverview).toHaveBeenCalledWith('org_1', 'prj_1')
  })
})
