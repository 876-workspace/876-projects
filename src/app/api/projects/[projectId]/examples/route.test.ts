import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ requireAccess: vi.fn(), create: vi.fn() }))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { knowledge: { examples: { create: mocks.create } } },
}))

const { POST } = await import('./route.js')

const ctx = (projectId = 'prj_a') => ({
  params: Promise.resolve({ projectId }),
})
const post = (body: unknown) =>
  new Request('http://localhost/x', {
    method: 'POST',
    body: JSON.stringify(body),
  })
const example = {
  entity: 'late-fees',
  statement: 'swst_1',
  title: 'Ten days',
  given: 'Invoice is 10 days overdue',
  when: 'The job runs',
  then: 'A fee is added',
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_a',
    userId: 'usr_1',
  })
  mocks.create.mockResolvedValue({ data: { id: 'swex_1' }, error: null })
})

describe('POST /api/projects/[projectId]/examples', () => {
  it('creates an example in the caller organization and project', async () => {
    const response = await POST(post(example), ctx())
    expect(response.status).toBe(201)
    expect(mocks.create).toHaveBeenCalledWith(
      'org_a',
      'prj_a',
      example,
      expect.anything()
    )
  })

  it('needs the documentation permission', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await POST(post(example), ctx())).status).toBe(403)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('answers not found for a private project the caller is not in', async () => {
    mocks.create.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/project-not-found',
        message: 'Project not found',
      },
    })
    expect((await POST(post(example), ctx('prj_private'))).status).toBe(404)
  })

  it('refuses an example without all three plain fields', async () => {
    expect(
      (await POST(post({ ...example, then: undefined }), ctx())).status
    ).toBe(422)
  })
})
