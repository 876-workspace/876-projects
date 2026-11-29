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
  new NextRequest('http://localhost/api/projects/prj_1/docs/pages/delete', {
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

describe('POST /api/projects/[projectId]/docs/pages/delete', () => {
  it('refuses deletion without confirm: true', async () => {
    const omitted = await POST(post({ pageIds: ['pg_1'] }), context)
    expect(omitted.status).toBe(422)

    const falsy = await POST(
      post({ pageIds: ['pg_1'], confirm: false }),
      context
    )
    expect(falsy.status).toBe(422)
    expect(mocks.sendClientRequest).not.toHaveBeenCalled()
  })

  it('forwards confirm: true with the signed-in maintainer access token', async () => {
    const response = await POST(
      post({ pageIds: ['pg_1'], confirm: true }),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.sendClientRequest).toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: 'https://projects.example.test' }),
      expect.objectContaining({
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/docs/pages/delete',
        body: { pageIds: ['pg_1'], confirm: true },
        headers: { authorization: 'Bearer person_token_1' },
        retry: false,
      })
    )
  })

  it('maps API maintainer denial to 403', async () => {
    mocks.sendClientRequest.mockResolvedValueOnce({
      networkError: false,
      ok: false,
      status: 403,
      payload: {
        data: null,
        error: {
          code: 'projects/docs-approval-forbidden',
          message: 'Maintainer permission required.',
        },
      },
    })
    const response = await POST(
      post({ pageIds: ['pg_1'], confirm: true }),
      context
    )
    expect(response.status).toBe(403)
  })
})
