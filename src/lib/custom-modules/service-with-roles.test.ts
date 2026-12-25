import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  return { session: vi.fn(), client: vi.fn(), fetch }
})
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: mock.session,
  isSignedSession: (session: { user: unknown } | null) => !!session?.user,
}))
vi.mock('@/lib/auth/api-context', () => ({
  getProjectsApiContext: async () => null,
}))
vi.mock('@876/projects/service', () => ({
  createProjectsServiceClient: mock.client,
}))
vi.mock('@/lib/clients/credential', () => ({
  getServiceCredential: () => ({}),
}))
import { serviceWithRoleKeys } from './service-with-roles.js'

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('PROJECTS_API_URL', 'https://projects.test')
  vi.stubGlobal('fetch', mock.fetch)
  mock.fetch.mockResolvedValue(
    Response.json({ data: { data: [] }, error: null })
  )
})

afterEach(() => {
  vi.unstubAllEnvs()
})

function actorFetch() {
  return mock.client.mock.calls[0][0].fetch as typeof globalThis.fetch
}

describe('Scoped custom dataset browser reads', () => {
  it('sends the verified session token instead of a caller-provided actor', async () => {
    mock.session.mockResolvedValue({
      user: { id: 'usr' },
      accessToken: 'signed-test-fixture',
    })
    serviceWithRoleKeys(['writer'], { attestPerson: true })
    await actorFetch()('https://projects.test', {
      headers: { 'x-actor-session-token': 'untrusted' },
    })
    const headers = new Headers(mock.fetch.mock.calls[0][1].headers)
    expect(headers.get('x-actor-session-token')).toBe('signed-test-fixture')
    expect(headers.get('x-app-role-keys')).toBe('writer')
  })

  it('does not fall back to an unrestricted service read when the session has no token', async () => {
    mock.session.mockResolvedValue({ user: { id: 'usr' } })
    serviceWithRoleKeys(['viewer'], { attestPerson: true })
    const response = await actorFetch()('https://projects.test', {
      headers: { 'x-actor-session-token': 'untrusted' },
    })
    expect(response.status).toBe(401)
    expect(mock.fetch).not.toHaveBeenCalled()
  })
})
