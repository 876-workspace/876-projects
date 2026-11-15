import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  session: vi.fn(),
  approve: vi.fn(),
  createClient: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: mocks.session,
  isSignedSession: (session: { user: unknown }) => session.user !== null,
}))
vi.mock('@/lib/configuration', () => ({
  projectsApiUrl: () => 'https://projects.example.test',
}))
vi.mock('@876/projects/session', () => ({
  createProjectsSessionClient: mocks.createClient,
}))

const { POST } = await import('./route.js')
const context = { params: Promise.resolve({ projectId: 'prj_1' }) }
const post = (body: unknown) =>
  new NextRequest('http://localhost/api/projects/prj_1/docs/approve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ response: null, orgId: 'org_1' })
  mocks.session.mockResolvedValue({
    user: { id: 'usr_1' },
    accessToken: 'token_1',
  })
  mocks.approve.mockResolvedValue({ data: { object: 'page' }, error: null })
  mocks.createClient.mockReturnValue({ docs: { approve: mocks.approve } })
})

describe('POST Docs approval', () => {
  it('approves with the signed-in person token, not the service client', async () => {
    const response = await POST(post({ pageRef: 'pg_1' }), context)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'documentation',
      permission: 'docs.maintain',
    })
    expect(mocks.createClient).toHaveBeenCalledWith({
      baseUrl: 'https://projects.example.test',
      accessToken: 'token_1',
    })
    expect(mocks.approve).toHaveBeenCalledWith('org_1', 'prj_1', 'pg_1', {
      signal: expect.any(AbortSignal),
    })
    expect(response.status).toBe(200)
  })

  it('returns authorization failures without approving', async () => {
    mocks.access.mockResolvedValue({
      response: new Response('Forbidden', { status: 403 }),
    })
    const response = await POST(post({ pageRef: 'pg_1' }), context)
    expect(response.status).toBe(403)
    expect(mocks.approve).not.toHaveBeenCalled()
  })

  it('maps the registered approval errors to statuses', async () => {
    mocks.approve.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/docs-approval-not-pending', message: 'x' },
    })
    expect((await POST(post({ pageRef: 'pg_1' }), context)).status).toBe(409)
    mocks.approve.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/docs-approval-forbidden', message: 'x' },
    })
    expect((await POST(post({ pageRef: 'pg_1' }), context)).status).toBe(403)
  })

  it('rejects a request without a page', async () => {
    const response = await POST(post({}), context)
    expect(response.status).toBe(422)
    expect(mocks.approve).not.toHaveBeenCalled()
  })
})
