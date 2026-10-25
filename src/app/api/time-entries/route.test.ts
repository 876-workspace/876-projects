import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getSession: vi.fn(),
  createEntry: vi.fn(),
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
  unixSecondsToDateOnly: (value: number) =>
    new Date(value * 1000).toISOString().slice(0, 10),
}))

const { POST } = await import('./route.js')

function request(body: unknown) {
  return new Request('http://localhost/api/time-entries', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const ENTRY = {
  projectId: 'prj_1',
  startedAt: 1788400000,
  endedAt: 1788403600,
  note: 'Wrote the migration',
}

const TIME_ENTRY = {
  object: 'time-entry',
  id: 'tte_1',
  organizationId: 'org_1',
  workerId: 'usr_1',
  workDate: '2026-09-03',
  startedAt: 1788400000,
  endedAt: 1788403600,
  durationMinutes: 60,
  source: 'manual',
  note: 'Wrote the migration',
  contextService: 'projects',
  contextResource: 'project',
  contextId: 'prj_1',
  parentContextResource: 'project',
  parentContextId: 'prj_1',
  approvalStatus: 'draft',
  timesheetId: null,
  createdBy: 'usr_1',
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
  mocks.createEntry.mockResolvedValue({ data: TIME_ENTRY, error: null })
  mocks.createClient.mockReturnValue({
    entries: { create: mocks.createEntry },
  })
})

describe('POST /api/time-entries', () => {
  it('requires the projects edit permission', async () => {
    await POST(request(ENTRY))

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.edit',
    })
  })

  it('creates the entry through the Time client with projects context', async () => {
    const response = await POST(request(ENTRY))

    expect(response.status).toBe(201)
    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.createEntry).toHaveBeenCalledWith('org_1', {
      workDate: '2026-09-03',
      startedAt: ENTRY.startedAt,
      endedAt: ENTRY.endedAt,
      note: ENTRY.note,
      source: 'manual',
      contextService: 'projects',
      contextResource: 'project',
      contextId: 'prj_1',
      parentContextResource: 'project',
      parentContextId: 'prj_1',
    })
  })

  it('never takes the actor from the body', async () => {
    const response = await POST(request({ ...ENTRY, userId: 'usr_attacker' }))

    expect(response.status).toBe(422)
    expect(mocks.createEntry).not.toHaveBeenCalled()
  })

  it('rejects a workerId smuggled in the payload', async () => {
    const response = await POST(request({ ...ENTRY, workerId: 'usr_attacker' }))

    expect(response.status).toBe(422)
    expect(mocks.createEntry).not.toHaveBeenCalled()
  })

  it('maps a work-item entry to the work-item context under the project parent', async () => {
    const response = await POST(request({ ...ENTRY, issueId: 'iss_7' }))

    expect(response.status).toBe(201)
    expect(mocks.createEntry).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        contextService: 'projects',
        contextResource: 'work-item',
        contextId: 'iss_7',
        parentContextResource: 'project',
        parentContextId: 'prj_1',
      })
    )
  })

  it('rejects a payload without a project', async () => {
    const response = await POST(request({ ...ENTRY, projectId: '' }))

    expect(response.status).toBe(422)
    expect(mocks.createEntry).not.toHaveBeenCalled()
  })

  it('returns the Time entry in the data envelope', async () => {
    const response = await POST(request(ENTRY))

    expect(await response.json()).toEqual({ data: TIME_ENTRY, error: null })
  })

  it('maps a Time service error to its status', async () => {
    mocks.createEntry.mockResolvedValue({
      data: null,
      error: { code: 'time/entry-locked', message: 'Locked.' },
    })

    const response = await POST(request(ENTRY))

    expect(response.status).toBe(409)
    expect((await response.json()).error).toMatchObject({
      message: 'Locked.',
    })
  })

  it('answers the authorization failure without touching the Time service', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 401 }),
    })

    const response = await POST(request(ENTRY))

    expect(response.status).toBe(401)
    expect(mocks.createEntry).not.toHaveBeenCalled()
  })
})
