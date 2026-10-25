import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getSession: vi.fn(),
  create: vi.fn(),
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
  unixSecondsToDateOnly: (value: number) =>
    new Date(value * 1000).toISOString().slice(0, 10),
}))

const { POST } = await import('./route.js')

function request(body: unknown) {
  return new Request('http://localhost/api/timesheets', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const PERIOD = { periodStart: 1788134400, periodEnd: 1788739199 }

const TIMESHEET = {
  object: 'timesheet',
  id: 'tsh_1',
  organizationId: 'org_1',
  workerId: 'usr_1',
  periodStart: '2026-08-31',
  periodEnd: '2026-09-06',
  status: 'draft',
  submittedAt: null,
  decidedAt: null,
  decidedBy: null,
  note: null,
  rejectionReason: null,
  createdAt: 1788403600,
  updatedAt: 1788403600,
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
  mocks.create.mockResolvedValue({ data: TIMESHEET, error: null })
  mocks.createClient.mockReturnValue({
    timesheets: { create: mocks.create },
  })
})

describe('POST /api/timesheets', () => {
  it('requires the projects edit permission', async () => {
    await POST(request(PERIOD))

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.edit',
    })
  })

  it('opens the sheet through the Time client with date-only bounds', async () => {
    const response = await POST(request(PERIOD))

    expect(response.status).toBe(201)
    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        periodStart: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        periodEnd: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      })
    )
    expect(mocks.create.mock.calls[0][1]).not.toHaveProperty('workerId')
    expect(mocks.create.mock.calls[0][1]).not.toHaveProperty('userId')
  })

  it('returns the new sheet in the data envelope', async () => {
    const response = await POST(request(PERIOD))

    expect(await response.json()).toEqual({ data: TIMESHEET, error: null })
  })

  it('rejects a payload that names its own user', async () => {
    const response = await POST(request({ ...PERIOD, userId: 'usr_attacker' }))

    expect(response.status).toBe(422)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('rejects a payload that names its own worker', async () => {
    const response = await POST(request({ ...PERIOD, workerId: 'usr_attacker' }))

    expect(response.status).toBe(422)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('rejects a payload without a period', async () => {
    const response = await POST(request({ periodStart: 1788134400 }))

    expect(response.status).toBe(422)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('reports a period the Time service refuses as unprocessable', async () => {
    mocks.create.mockResolvedValue({
      data: null,
      error: {
        code: 'time/invalid-request',
        message: 'periodEnd must be at or after periodStart.',
      },
    })

    const response = await POST(
      request({ periodStart: PERIOD.periodEnd, periodEnd: PERIOD.periodStart })
    )

    expect(response.status).toBe(422)
  })

  it('answers the authorization failure without touching the service', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 401 }),
    })

    const response = await POST(request(PERIOD))

    expect(response.status).toBe(401)
    expect(mocks.create).not.toHaveBeenCalled()
  })
})
