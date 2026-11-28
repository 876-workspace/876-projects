import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  update: vi.fn(),
  createIssue: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issues: { create: mocks.createIssue },
    knowledge: { statements: { update: mocks.update } },
  },
}))

const { POST } = await import('./route.js')

const ctx = (projectId = 'prj_a') => ({
  params: Promise.resolve({ projectId, id: 'swst_1' }),
})
const post = (body: unknown) =>
  new Request('http://localhost/x', {
    method: 'POST',
    body: JSON.stringify(body),
  })
const body = {
  title: 'Fee is 3 percent',
  description: 'Saw it',
  expectedRevision: 4,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_a',
    userId: 'usr_1',
  })
  mocks.createIssue.mockResolvedValue({ data: { id: 'iss_9' }, error: null })
  mocks.update.mockResolvedValue({ data: { id: 'swst_1' }, error: null })
})

describe('POST /api/projects/[projectId]/statements/[id]/problem', () => {
  it('creates the Issue in the project, then records that the code differs and links it', async () => {
    const response = await POST(post(body), ctx())
    expect(response.status).toBe(201)
    expect(mocks.createIssue).toHaveBeenCalledWith(
      'org_a',
      expect.objectContaining({
        title: 'Fee is 3 percent',
        projectId: 'prj_a',
        creatorUserId: 'usr_1',
      })
    )
    expect(mocks.update).toHaveBeenCalledWith(
      'org_a',
      'prj_a',
      'swst_1',
      expect.objectContaining({
        observed: 'differs',
        issueId: 'iss_9',
        expectedRevision: 4,
      }),
      expect.anything()
    )
  })

  it('needs the documentation permission', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await POST(post(body), ctx())).status).toBe(403)
    expect(mocks.createIssue).not.toHaveBeenCalled()
  })

  it('does not name a private project: the Issue failure is returned as not found', async () => {
    mocks.createIssue.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/project-not-found',
        message: 'Project not found',
      },
    })
    const response = await POST(post(body), ctx('prj_private'))
    expect(response.status).toBe(404)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('refuses an empty title', async () => {
    expect((await POST(post({ ...body, title: ' ' }), ctx())).status).toBe(422)
  })
})
