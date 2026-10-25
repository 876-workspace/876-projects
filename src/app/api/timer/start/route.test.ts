import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getSession: vi.fn(),
  start: vi.fn(),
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
  TIME_CONTEXT_SERVICE: 'projects',
  TIME_PROJECT_RESOURCE: 'project',
  TIME_WORK_ITEM_RESOURCE: 'work-item',
}))

const { POST } = await import('./route.js')

function request(body: unknown) {
  return new Request('http://localhost/api/timer/start', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const STARTED = {
  object: 'time-entry',
  id: 'tte_1',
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
  mocks.start.mockResolvedValue({ data: STARTED, error: null })
  mocks.createClient.mockReturnValue({
    timers: { start: mocks.start },
  })
})

describe('POST /api/timer/start', () => {
  it('requires the projects edit permission', async () => {
    await POST(request({ projectId: 'prj_1' }))

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.edit',
    })
  })

  it('starts the timer through the Time client with projects context', async () => {
    const response = await POST(request({ projectId: 'prj_1' }))

    expect(response.status).toBe(201)
    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.start).toHaveBeenCalledWith('org_1', {
      note: undefined,
      contextService: 'projects',
      contextResource: 'project',
      contextId: 'prj_1',
      parentContextResource: 'project',
      parentContextId: 'prj_1',
    })
  })

  it('starts a work-item timer under the project parent', async () => {
    const response = await POST(
      request({ projectId: 'prj_1', issueId: 'iss_3' })
    )

    expect(response.status).toBe(201)
    expect(mocks.start).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        contextResource: 'work-item',
        contextId: 'iss_3',
        parentContextId: 'prj_1',
      })
    )
  })

  it('returns the started Time entry', async () => {
    const response = await POST(request({ projectId: 'prj_1' }))

    expect(await response.json()).toEqual({ data: STARTED, error: null })
  })

  it('rejects a payload that names its own user', async () => {
    const response = await POST(
      request({ projectId: 'prj_1', userId: 'usr_attacker' })
    )

    expect(response.status).toBe(422)
    expect(mocks.start).not.toHaveBeenCalled()
  })

  it('rejects a payload that names its own worker', async () => {
    const response = await POST(
      request({ projectId: 'prj_1', workerId: 'usr_attacker' })
    )

    expect(response.status).toBe(422)
    expect(mocks.start).not.toHaveBeenCalled()
  })

  it('rejects a payload without a project', async () => {
    const response = await POST(request({ projectId: '  ' }))

    expect(response.status).toBe(422)
    expect(mocks.start).not.toHaveBeenCalled()
  })

  it('maps an already-running timer to 409', async () => {
    mocks.start.mockResolvedValue({
      data: null,
      error: {
        code: 'time/timer-already-running',
        message: 'A timer is already running.',
      },
    })

    const response = await POST(request({ projectId: 'prj_1' }))

    expect(response.status).toBe(409)
  })

  it('answers the authorization failure without touching the Time service', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 401 }),
    })

    const response = await POST(request({ projectId: 'prj_1' }))

    expect(response.status).toBe(401)
    expect(mocks.start).not.toHaveBeenCalled()
  })
})
