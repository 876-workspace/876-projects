import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getSession: vi.fn(),
  approve: vi.fn(),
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
  return new Request('http://localhost/api/timesheets/tsh_1/approve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const TIMESHEET = { object: 'timesheet', id: 'tsh_1', status: 'approved' }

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
  mocks.approve.mockResolvedValue({ data: TIMESHEET, error: null })
  mocks.createClient.mockReturnValue({
    timesheets: { approve: mocks.approve },
  })
})

describe('POST /api/timesheets/[timesheetId]/approve', () => {
  it('requires the projects edit permission', async () => {
    await POST(request({}), context)

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.edit',
    })
  })

  it('approves through the Time client as the session identity, never the payload', async () => {
    const response = await POST(request({ note: 'Looks right' }), context)

    expect(response.status).toBe(200)
    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.approve).toHaveBeenCalledWith('org_1', 'tsh_1', {
      note: 'Looks right',
    })
  })

  it('rejects a payload that tries to name its own approver', async () => {
    const response = await POST(
      request({ decidedBy: 'usr_attacker', note: null }),
      context
    )

    expect(response.status).toBe(422)
    expect(mocks.approve).not.toHaveBeenCalled()
  })

  it('rejects a payload that tries to name its own user', async () => {
    const response = await POST(request({ userId: 'usr_attacker' }), context)

    expect(response.status).toBe(422)
    expect(mocks.approve).not.toHaveBeenCalled()
  })

  it('returns the decided sheet in the data envelope', async () => {
    const response = await POST(request({}), context)

    expect(await response.json()).toEqual({ data: TIMESHEET, error: null })
  })

  it('maps a decision on the approver’s own sheet to 403', async () => {
    mocks.approve.mockResolvedValue({
      data: null,
      error: {
        code: 'time/self-approval',
        message: 'A timesheet cannot be approved by its owner.',
      },
    })

    const response = await POST(request({}), context)

    expect(response.status).toBe(403)
  })

  it('maps a sheet that is not awaiting a decision to 409', async () => {
    mocks.approve.mockResolvedValue({
      data: null,
      error: {
        code: 'time/invalid-transition',
        message: 'That timesheet is not awaiting a decision.',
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
    expect(mocks.approve).not.toHaveBeenCalled()
  })
})
