import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  projectPullRequest: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    code: {
      projectPullRequest: mocks.projectPullRequest,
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
  mocks.projectPullRequest.mockResolvedValue({
    data: {
      object: 'code-pull-request',
      id: 'pr_1',
      number: 10,
      state: 'open',
      reviewState: 'APPROVED',
      checksState: 'PASSING',
    },
    error: null,
  })
})

describe('GET /api/projects/[projectId]/code/pull-requests/[pullRequestId]', () => {
  it('requires projects.view permission on projects module', async () => {
    const res = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ projectId: 'prj_1', pullRequestId: 'pr_1' }),
    })
    expect(res.status).toBe(200)
    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
    expect(mocks.projectPullRequest).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'pr_1'
    )
  })

  it('surfaces unauthorized response when access is denied', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 403,
      }),
    })
    const res = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ projectId: 'prj_1', pullRequestId: 'pr_1' }),
    })
    expect(res.status).toBe(403)
    expect(mocks.projectPullRequest).not.toHaveBeenCalled()
  })

  it('maps missing pull request to 404', async () => {
    mocks.projectPullRequest.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/github-pull-request-not-found',
        message: 'Not found',
      },
    })
    const res = await GET(new Request('http://localhost'), {
      params: Promise.resolve({
        projectId: 'prj_1',
        pullRequestId: 'pr_missing',
      }),
    })
    expect(res.status).toBe(404)
  })
})
