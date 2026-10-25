import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  createPost: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { discussions: { createPost: mocks.createPost } },
}))

const { POST } = await import('./route.js')

function request(body: unknown) {
  return new Request(
    'http://localhost/api/projects/prj_1/discussions/dsc_1/posts',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }
  )
}

const context = {
  params: Promise.resolve({ projectId: 'prj_1', discussionId: 'dsc_1' }),
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  })
  mocks.createPost.mockResolvedValue({
    data: { object: 'projects.discussion-post', id: 'post_1' },
    error: null,
  })
})

describe('POST discussion posts', () => {
  it('posts markdown replies attributed to the session user', async () => {
    const response = await POST(request({ body: 'Reply' }), context)

    expect(mocks.createPost).toHaveBeenCalledWith('org_1', 'prj_1', 'dsc_1', {
      body: 'Reply',
      authorUserId: 'usr_1',
    })
    expect(response.status).toBe(201)
  })

  it('forwards rich replies', async () => {
    const content = { schema: '876.richdoc', version: 1, blocks: [] }
    const response = await POST(
      request({ contentFormat: 'richdoc', content }),
      context
    )

    expect(mocks.createPost).toHaveBeenCalledWith('org_1', 'prj_1', 'dsc_1', {
      contentFormat: 'richdoc',
      content,
      authorUserId: 'usr_1',
    })
    expect(response.status).toBe(201)
  })

  it('rejects mixed bodies without calling the client', async () => {
    const response = await POST(
      request({ body: 'Reply', contentFormat: 'richdoc', content: {} }),
      context
    )

    expect(response.status).toBe(422)
    expect(mocks.createPost).not.toHaveBeenCalled()
  })
})
