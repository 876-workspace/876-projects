import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getSession: vi.fn(),
  reject: vi.fn(),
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

const context = { params: Promise.resolve({ timesheetId: 'tsh_1' }) }

function request(body: unknown) {
  return new Request('http://localhost/api/timesheets/tsh_1/reject', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const TIMESHEET = { object: 'timesheet', id: 'tsh_1', status: 'rejected' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_manager',
  })
  mocks.getSession.mockResolvedValue({
    user: { id: 'usr_manager' },
    accessToken: 'tok_1',
  })
  mocks.reject.mockResolvedValue({ data: TIMESHEET, error: null })
  mocks.createClient.mockReturnValue({
    timesheets: { reject: mocks.reject },
  })
})

describe('POST /api/timesheets/[timesheetId]/reject', () => {
  it('requires the projects edit permission', async () => {
    await POST(request({ note: 'Wrong project' }), context)

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.edit',
    })
  })

  it('rejects through the Time client with the reason, never a payload actor', async () => {
    const response = await POST(request({ note: 'Wrong project' }), context)

    expect(response.status).toBe(200)
    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.reject).toHaveBeenCalledWith('org_1', 'tsh_1', {
      rejectionReason: 'Wrong project',
    })
  })

  it('requires a rejection reason', async () => {
    const response = await POST(request({ note: '' }), context)

    expect(response.status).toBe(422)
    expect(mocks.reject).not.toHaveBeenCalled()
  })

  it('rejects a payload that tries to name its own decider', async () => {
    const response = await POST(
      request({ note: 'Wrong project', decidedBy: 'usr_attacker' }),
      context
    )

    expect(response.status).toBe(422)
    expect(mocks.reject).not.toHaveBeenCalled()
  })

  it('returns the rejected sheet in the data envelope', async () => {
    const response = await POST(request({ note: 'Wrong project' }), context)

    expect(await response.json()).toEqual({ data: TIMESHEET, error: null })
  })

  it('maps a sheet that is not awaiting a decision to 409', async () => {
    mocks.reject.mockResolvedValue({
      data: null,
      error: {
        code: 'time/invalid-transition',
        message: 'That timesheet is not awaiting a decision.',
      },
    })

    const response = await POST(request({ note: 'Wrong project' }), context)

    expect(response.status).toBe(409)
  })

  it('answers the authorization failure without touching the Time service', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })

    const response = await POST(request({ note: 'Wrong project' }), context)

    expect(response.status).toBe(403)
    expect(mocks.reject).not.toHaveBeenCalled()
  })
})
