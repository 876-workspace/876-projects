import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getSession: vi.fn(),
  retrieve: vi.fn(),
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

const { GET } = await import('./route.js')

const TIMER = {
  object: 'time-entry',
  id: 'tte_run',
  organizationId: 'org_1',
  workerId: 'usr_1',
  workDate: '2026-09-01',
  startedAt: 1788400000,
  endedAt: null,
  durationMinutes: null,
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
  updatedAt: 1788400000,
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
  mocks.retrieve.mockResolvedValue({ data: TIMER, error: null })
  mocks.createClient.mockReturnValue({
    timers: { retrieve: mocks.retrieve },
  })
})

describe('GET /api/timer', () => {
  it('requires the projects view permission', async () => {
    await GET()

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.view',
    })
  })

  it('reads the running timer through the Time client as the session identity', async () => {
    const response = await GET()

    expect(response.status).toBe(200)
    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.retrieve).toHaveBeenCalledWith('org_1')
  })

  it('returns the running Time entry', async () => {
    const response = await GET()

    expect(await response.json()).toEqual({ data: TIMER, error: null })
  })

  it('returns null when no timer is running', async () => {
    mocks.retrieve.mockResolvedValue({ data: null, error: null })

    const response = await GET()

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ data: null, error: null })
  })

  it('answers the authorization failure without touching the Time service', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 401 }),
    })

    const response = await GET()

    expect(response.status).toBe(401)
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })
})
