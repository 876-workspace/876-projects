import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  session: vi.fn(),
  sendClientRequest: vi.fn(),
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
vi.mock('@/lib/clients/projects', () => ({ projects: { docs: {} } }))
vi.mock('@/lib/clients/credential', () => ({
  getServiceCredential: () => ({ headersFor: vi.fn() }),
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: vi.fn(),
}))
vi.mock('@876/projects/shared/core/client/index', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@876/projects/shared/core/client/index')
    >()
  return {
    ...actual,
    sendClientRequest: mocks.sendClientRequest,
  }
})

const { POST } = await import('./route.js')
const context = { params: Promise.resolve({ projectId: 'prj_1' }) }
const post = (body: unknown) =>
  new NextRequest('http://localhost/api/projects/prj_1/docs/pages/archive', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  })
  mocks.session.mockResolvedValue({
    user: { id: 'usr_1' },
    accessToken: 'person_token_1',
  })
  mocks.sendClientRequest.mockResolvedValue({
    networkError: false,
    ok: true,
    status: 200,
    payload: { data: { updated: ['pg_1'], missing: [] }, error: null },
  })
})

describe('POST /api/projects/[projectId]/docs/pages/archive', () => {
  it('archives with the signed-in maintainer access token', async () => {
    const response = await POST(post({ pageIds: ['pg_1'] }), context)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      data: { updated: ['pg_1'], missing: [] },
      error: null,
    })
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'documentation',
      permission: 'docs.maintain',
    })
    expect(mocks.sendClientRequest).toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: 'https://projects.example.test' }),
      expect.objectContaining({
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/docs/pages/archive',
        body: { pageIds: ['pg_1'] },
        headers: { authorization: 'Bearer person_token_1' },
        retry: false,
      })
    )
  })

  it('rejects readers without docs.maintain', async () => {
    mocks.access.mockResolvedValueOnce({
      response: new Response('Forbidden', { status: 403 }),
    })
    const response = await POST(post({ pageIds: ['pg_1'] }), context)
    expect(response.status).toBe(403)
    expect(mocks.sendClientRequest).not.toHaveBeenCalled()
  })

  it('rejects more than 100 page ids with 422', async () => {
    const pageIds = Array.from({ length: 101 }, (_, i) => `pg_${i + 1}`)
    const response = await POST(post({ pageIds }), context)
    expect(response.status).toBe(422)
    expect(mocks.sendClientRequest).not.toHaveBeenCalled()
  })

  it('returns 401 when no signed session access token is available', async () => {
    mocks.session.mockResolvedValueOnce({ user: null, accessToken: null })
    const response = await POST(post({ pageIds: ['pg_1'] }), context)
    expect(response.status).toBe(401)
    expect(mocks.sendClientRequest).not.toHaveBeenCalled()
  })
})
