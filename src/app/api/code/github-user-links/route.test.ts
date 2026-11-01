import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  listUserLinks: vi.fn(),
  createUserLink: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    code: {
      listUserLinks: mocks.listUserLinks,
      createUserLink: mocks.createUserLink,
    },
  },
}))

const { GET, POST } = await import('./route.js')

function request(body?: unknown) {
  return new NextRequest('http://localhost/api/code/github-user-links', {
    method: 'POST',
    headers:
      body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
  mocks.listUserLinks.mockResolvedValue({
    data: { object: 'list', data: [] },
    error: null,
  })
  mocks.createUserLink.mockResolvedValue({
    data: { object: 'github-user-link', id: 'link_1' },
    error: null,
  })
})

describe('GET /api/code/github-user-links', () => {
  it('requires projects.view permission on integrations module', async () => {
    await GET()

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'integrations',
      permission: 'projects.view',
    })
    expect(mocks.listUserLinks).toHaveBeenCalledWith('org_1')
  })
})

describe('POST /api/code/github-user-links', () => {
  it('requires projects.edit permission on integrations module', async () => {
    await POST(
      request({
        userId: 'usr_1',
        githubUserId: '12345',
        githubLogin: 'octocat',
      })
    )

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'integrations',
      permission: 'projects.edit',
    })
    expect(mocks.createUserLink).toHaveBeenCalledWith('org_1', {
      userId: 'usr_1',
      githubUserId: '12345',
      githubLogin: 'octocat',
      actorUserId: 'user_1',
    })
  })

  it('rejects invalid inputs', async () => {
    const res = await POST(
      request({
        userId: '',
        githubUserId: 'invalid',
        githubLogin: '',
      })
    )
    expect(res.status).toBe(400)
    expect(mocks.createUserLink).not.toHaveBeenCalled()
  })
})
