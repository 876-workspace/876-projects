import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getSession: vi.fn(),
  discard: vi.fn(),
  createClient: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: mocks.getSession,
}))
vi.mock('@/lib/clients/time', () => ({
  createTimeSessionClient: mocks.createClient,
}))

const { POST } = await import('./route.js')

function request(body: unknown) {
  return new Request('http://localhost/api/timer/discard', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  })
  mocks.getSession.mockResolvedValue({
    user: { id: 'usr_1' },
    accessToken: 'tok_1',
  })
  mocks.discard.mockResolvedValue({
    data: { object: 'time-entry', id: 'tte_run', deleted: true },
    error: null,
  })
  mocks.createClient.mockReturnValue({
    timers: { discard: mocks.discard },
  })
})

describe('POST /api/timer/discard', () => {
  it('requires the projects edit permission', async () => {
    await POST(request({}))

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.edit',
    })
  })

  it('discards the session timer through the Time client', async () => {
    const response = await POST(request({}))

    expect(response.status).toBe(200)
    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.discard).toHaveBeenCalledWith('org_1')
  })

  it('rejects a payload that smuggles an actor', async () => {
    const response = await POST(request({ workerId: 'usr_attacker' }))

    expect(response.status).toBe(422)
    expect(mocks.discard).not.toHaveBeenCalled()
  })

  it('maps a missing timer to 404', async () => {
    mocks.discard.mockResolvedValue({
      data: null,
      error: { code: 'time/timer-not-found', message: 'No timer is running.' },
    })

    const response = await POST(request({}))

    expect(response.status).toBe(404)
  })

  it('answers the authorization failure without touching the Time service', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 401 }),
    })

    const response = await POST(request({}))

    expect(response.status).toBe(401)
    expect(mocks.discard).not.toHaveBeenCalled()
  })
})
