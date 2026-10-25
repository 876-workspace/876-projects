import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  getSession: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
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

const { DELETE, PATCH } = await import('./route.js')

const context = { params: Promise.resolve({ timeEntryId: 'tte_1' }) }

function patchRequest(body: unknown) {
  return new Request('http://localhost/api/time-entries/tte_1', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const TIME_ENTRY = {
  object: 'time-entry',
  id: 'tte_1',
  organizationId: 'org_1',
  workerId: 'usr_1',
  workDate: '2026-09-01',
  startedAt: 1788400000,
  endedAt: 1788407200,
  durationMinutes: 120,
  source: 'manual',
  note: 'Corrected to the afternoon',
  contextService: 'projects',
  contextResource: 'project',
  contextId: 'prj_1',
  parentContextResource: 'project',
  parentContextId: 'prj_1',
  approvalStatus: 'draft',
  timesheetId: null,
  createdBy: 'usr_1',
  createdAt: 1788403600,
  updatedAt: 1788407200,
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
  mocks.update.mockResolvedValue({ data: TIME_ENTRY, error: null })
  mocks.remove.mockResolvedValue({
    data: { object: 'time-entry', id: 'tte_1', deleted: true },
    error: null,
  })
  mocks.createClient.mockReturnValue({
    entries: { update: mocks.update, delete: mocks.remove },
  })
})

describe('PATCH /api/time-entries/[timeEntryId]', () => {
  it('requires the projects edit permission', async () => {
    await PATCH(patchRequest({ note: 'x' }), context)

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.edit',
    })
  })

  it('updates through the Time client without any actor in the payload', async () => {
    const response = await PATCH(
      patchRequest({ startedAt: 1788400000, endedAt: 1788407200 }),
      context
    )

    expect(response.status).toBe(200)
    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.update).toHaveBeenCalledWith('org_1', 'tte_1', {
      startedAt: 1788400000,
      endedAt: 1788407200,
    })
  })

  it('rejects a workerId smuggled in the payload', async () => {
    const response = await PATCH(
      patchRequest({ note: 'x', workerId: 'usr_attacker' }),
      context
    )

    expect(response.status).toBe(422)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('rejects a userId smuggled in the payload', async () => {
    const response = await PATCH(
      patchRequest({ note: 'x', userId: 'usr_attacker' }),
      context
    )

    expect(response.status).toBe(422)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('maps a project move to the Time context fields', async () => {
    const response = await PATCH(
      patchRequest({ projectId: 'prj_2', issueId: 'iss_9' }),
      context
    )

    expect(response.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith(
      'org_1',
      'tte_1',
      expect.objectContaining({
        contextService: 'projects',
        contextResource: 'work-item',
        contextId: 'iss_9',
        parentContextResource: 'project',
        parentContextId: 'prj_2',
      })
    )
  })

  it('maps a locked entry to its status', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'time/entry-locked',
        message: 'That entry is on a submitted timesheet.',
      },
    })

    const response = await PATCH(patchRequest({ note: 'x' }), context)

    expect(response.status).toBe(409)
  })

  it('returns the updated Time entry in the data envelope', async () => {
    const response = await PATCH(patchRequest({ note: 'x' }), context)

    expect(await response.json()).toEqual({ data: TIME_ENTRY, error: null })
  })

  it('answers the authorization failure without touching the Time service', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })

    const response = await PATCH(patchRequest({ note: 'x' }), context)

    expect(response.status).toBe(403)
    expect(mocks.update).not.toHaveBeenCalled()
  })
})

describe('DELETE /api/time-entries/[timeEntryId]', () => {
  function deleteRequest() {
    return new Request('http://localhost/api/time-entries/tte_1', {
      method: 'DELETE',
    })
  }

  it('deletes through the Time client as the session identity', async () => {
    const response = await DELETE(deleteRequest(), context)

    expect(response.status).toBe(200)
    expect(mocks.createClient).toHaveBeenCalledWith('tok_1')
    expect(mocks.remove).toHaveBeenCalledWith('org_1', 'tte_1')
  })

  it('returns the deletion in the data envelope', async () => {
    const response = await DELETE(deleteRequest(), context)

    expect(await response.json()).toEqual({
      data: { object: 'time-entry', id: 'tte_1', deleted: true },
      error: null,
    })
  })

  it('maps a locked entry to its status', async () => {
    mocks.remove.mockResolvedValue({
      data: null,
      error: { code: 'time/entry-locked', message: 'Locked.' },
    })

    const response = await DELETE(deleteRequest(), context)

    expect(response.status).toBe(409)
  })
})
