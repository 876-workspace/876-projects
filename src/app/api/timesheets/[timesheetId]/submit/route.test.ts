import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getSession: vi.fn(),
  submit: vi.fn(),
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
  return new Request('http://localhost/api/timesheets/tsh_1/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const TIMESHEET = { object: 'timesheet', id: 'tsh_1', status: 'submitted' }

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
  mocks.submit.mockResolvedValue({ data: TIMESHEET, error: null })
  mocks.createClient.mockReturnValue({
    timesheets: { submit: mocks.submit },
  })
})

describe('POST /api/timesheets/[timesheetId]/submit', () => {
  it('requires the projects edit permission', async () => {
    await POST(request({}), context)

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.edit',
    })
  })

  it('submits through the Time client as the session identity', async () => {
    const response = await POST(request({}), context)

    expect(response.status).toBe(200)
    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.submit).toHaveBeenCalledWith('org_1', 'tsh_1')
  })

  it('returns the submitted sheet in the data envelope', async () => {
    const response = await POST(request({}), context)

    expect(await response.json()).toEqual({ data: TIMESHEET, error: null })
  })

  it('rejects a payload that tries to name its own user', async () => {
    const response = await POST(request({ userId: 'usr_attacker' }), context)

    expect(response.status).toBe(422)
    expect(mocks.submit).not.toHaveBeenCalled()
  })

  it('rejects a payload that tries to name its own worker', async () => {
    const response = await POST(request({ workerId: 'usr_attacker' }), context)

    expect(response.status).toBe(422)
    expect(mocks.submit).not.toHaveBeenCalled()
  })

  it('maps a sheet that is not the caller’s to 403', async () => {
    mocks.submit.mockResolvedValue({
      data: null,
      error: {
        code: 'time/timesheet-forbidden',
        message: 'That timesheet belongs to someone else.',
      },
    })

    const response = await POST(request({}), context)

    expect(response.status).toBe(403)
  })

  it('maps a sheet that is no longer a draft to 409', async () => {
    mocks.submit.mockResolvedValue({
      data: null,
      error: {
        code: 'time/invalid-transition',
        message: 'That timesheet cannot be submitted.',
      },
    })

    const response = await POST(request({}), context)

    expect(response.status).toBe(409)
  })

  it('answers the authorization failure without touching the Time service', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })

    const response = await POST(request({}), context)

    expect(response.status).toBe(403)
    expect(mocks.submit).not.toHaveBeenCalled()
  })
})
