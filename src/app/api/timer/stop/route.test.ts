import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getSession: vi.fn(),
  stop: vi.fn(),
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
  return new Request('http://localhost/api/timer/stop', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const STOPPED = {
  object: 'time-entry',
  id: 'tte_1',
  organizationId: 'org_1',
  workerId: 'usr_1',
  workDate: '2026-09-01',
  startedAt: 1788400000,
  endedAt: 1788402520,
  durationMinutes: 42,
  source: 'timer',
  note: null,
  contextService: 'projects',
  contextResource: 'project',
  contextId: 'prj_1',
  parentContextResource: 'project',
  parentContextId: 'prj_1',
  approvalStatus: 'draft',
  timesheetId: null,
  createdBy: 'usr_1',
  createdAt: 1788400000,
  updatedAt: 1788402520,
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
  mocks.stop.mockResolvedValue({ data: STOPPED, error: null })
  mocks.createClient.mockReturnValue({
    timers: { stop: mocks.stop },
  })
})

describe('POST /api/timer/stop', () => {
  it('requires the projects edit permission', async () => {
    await POST(request({}))

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.edit',
    })
  })

  it('stops the session timer through the Time client', async () => {
    const response = await POST(request({}))

    expect(response.status).toBe(200)
    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.stop).toHaveBeenCalledWith('org_1')
  })

  it('returns the closed Time entry, whose duration the service computed', async () => {
    const response = await POST(request({}))

    expect(await response.json()).toEqual({ data: STOPPED, error: null })
  })

  it('rejects a payload that smuggles an actor or context', async () => {
    const response = await POST(request({ userId: 'usr_attacker' }))

    expect(response.status).toBe(422)
    expect(mocks.stop).not.toHaveBeenCalled()
  })

  it('maps a missing timer to 404', async () => {
    mocks.stop.mockResolvedValue({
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
    expect(mocks.stop).not.toHaveBeenCalled()
  })
})
