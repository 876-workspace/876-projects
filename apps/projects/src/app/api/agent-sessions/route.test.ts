import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  list: vi.fn(),
  retrieve: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { agentSessions: { list: mocks.list, retrieve: mocks.retrieve } },
}))
const { GET } = await import('./route')
const { GET: retrieve } = await import('./[sessionId]/route')
beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ response: null, orgId: 'session-org' })
  mocks.list.mockResolvedValue({ data: { sessions: [] }, error: null })
  mocks.retrieve.mockResolvedValue({ data: { id: 'session' }, error: null })
})
it('requires delivery access and the existing feature flag before either SDK call', async () => {
  mocks.auth.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  })
  expect(
    (await GET(new Request('http://localhost/api/agent-sessions'))).status
  ).toBe(403)
  expect(
    (
      await retrieve(new Request('http://localhost'), {
        params: Promise.resolve({ sessionId: 'session' }),
      })
    ).status
  ).toBe(403)
  expect(mocks.list).not.toHaveBeenCalled()
  expect(mocks.retrieve).not.toHaveBeenCalled()
  expect(mocks.auth).toHaveBeenCalledWith({
    module: 'delivery',
    permission: 'delivery.view',
    feature: 'projects-live-delivery',
  })
})
it('validates filters and rejects a caller-selected organization', async () => {
  for (const query of ['state=bad', 'limit=201', 'limit=0', 'orgId=foreign']) {
    expect(
      (await GET(new Request(`http://localhost/api/agent-sessions?${query}`)))
        .status
    ).toBe(422)
  }
  expect(mocks.list).not.toHaveBeenCalled()
})
it('proxies all supported list filters under the authenticated organization', async () => {
  const response = await GET(
    new Request(
      'http://localhost/api/agent-sessions?state=all&harness=codex&projectId=p&rootId=r&limit=5'
    )
  )
  expect(mocks.list).toHaveBeenCalledWith(
    'session-org',
    { state: 'all', harness: 'codex', projectId: 'p', rootId: 'r', limit: 5 },
    expect.objectContaining({ signal: expect.any(AbortSignal) })
  )
  expect(await response.json()).toEqual({ data: { sessions: [] }, error: null })
  expect(response.headers.get('cache-control')).toBe('private, no-store')
})
it('retrieves session details under the authenticated organization', async () => {
  const response = await retrieve(new Request('http://localhost'), {
    params: Promise.resolve({ sessionId: 'session' }),
  })
  expect(mocks.retrieve).toHaveBeenCalledWith(
    'session-org',
    'session',
    expect.objectContaining({ signal: expect.any(AbortSignal) })
  )
  expect(await response.json()).toEqual({
    data: { id: 'session' },
    error: null,
  })
})

it('preserves a missing session as a 404', async () => {
  mocks.retrieve.mockResolvedValue({
    data: null,
    error: {
      code: 'agent-sessions/not-found',
      message: 'Agent session not found.',
    },
  })
  const response = await retrieve(new Request('http://localhost'), {
    params: Promise.resolve({ sessionId: 'missing' }),
  })
  expect(response.status).toBe(404)
})
