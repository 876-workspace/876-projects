import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const { api, verify } = vi.hoisted(() => ({
  api: {
    listTimeEntries: vi.fn(),
    currentTimer: vi.fn(),
    startTimer: vi.fn(),
    stopTimer: vi.fn(),
    removeTimeEntry: vi.fn(),
    createTimeEntry: vi.fn(),
    listTimesheets: vi.fn(),
    createTimesheet: vi.fn(),
    retrieveTimeEntry: vi.fn(),
    retrieveTimesheet: vi.fn(),
    submitTimesheet: vi.fn(),
    recallTimesheet: vi.fn(),
    approveTimesheet: vi.fn(),
    rejectTimesheet: vi.fn(),
    listTimesheetEvents: vi.fn(),
  },
  verify: vi.fn(),
}))
vi.mock('../identity/local-auth.js', () => ({ verifyLocalSession: verify }))
vi.mock('../../modules/time/index.js', async () => ({
  ...(await vi.importActual('../../modules/time/time.schemas.js')),
  ...api,
}))
import { timeLocal } from './local.js'
const row = () => ({
  id: 'te_local',
  object: 'projects.time-entry',
  tenantId: 'tenant_local',
  projectId: 'project_local',
  issueId: 'issue_local',
  userId: 'user_local',
  startedAt: 1792886400,
  endedAt: 1792890000,
  durationMinutes: 60,
  approvalStatus: 'draft',
  timesheetId: null,
  createdBy: 'user_local',
  createdAt: 1792886400,
  updatedAt: 1792890000,
  note: null,
})
beforeEach(() => {
  vi.clearAllMocks()
  verify.mockResolvedValue({
    userId: 'user_local',
    organizationId: 'org_local',
  })
  api.listTimeEntries.mockResolvedValue({ data: [row()], error: null })
  api.currentTimer.mockResolvedValue({ data: null, error: null })
  api.createTimeEntry.mockResolvedValue({ data: row(), error: null })
  api.retrieveTimeEntry.mockResolvedValue({ data: row(), error: null })
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('Unexpected network access')
    })
  )
})
afterEach(() => vi.unstubAllGlobals())
it('enables local time and reads existing Projects entries through the host contract', async () => {
  expect(timeLocal).toMatchObject({ kind: 'local', enabled: true })
  const result = await timeLocal
    .createClient({ accessToken: 'local-session' })
    .entries.list('org_local', { contextId: 'issue_local', limit: 1 })
  expect(result).toMatchObject({
    error: null,
    data: {
      hasMore: false,
      data: [
        {
          object: 'time-entry',
          organizationId: 'org_local',
          workerId: 'user_local',
          contextResource: 'work-item',
          contextId: 'issue_local',
          parentContextId: 'project_local',
          durationMinutes: 60,
        },
      ],
    },
  })
  expect(api.listTimeEntries).toHaveBeenCalledWith('org_local', {
    userId: 'user_local',
    from: undefined,
    to: undefined,
    approvalStatus: undefined,
  })
  expect(fetch).not.toHaveBeenCalled()
})
it('maps manual entries to Projects persistence and rejects unsupported contexts', async () => {
  const client = timeLocal.createClient({ actorUserId: 'user_local' })
  expect(
    (
      await client.entries.create('org_local', {
        contextService: 'projects',
        contextResource: 'project',
        contextId: 'project_local',
        workDate: '2026-10-25',
        durationMinutes: 60,
      })
    ).data?.id
  ).toBe('te_local')
  expect(api.createTimeEntry).toHaveBeenCalledWith(
    'org_local',
    expect.objectContaining({
      userId: 'user_local',
      projectId: 'project_local',
      startedAt: 1792886400,
      endedAt: 1792890000,
    })
  )
  api.createTimeEntry.mockClear()
  expect(
    (await client.entries.create('org_local', { contextService: 'other' }))
      .error?.code
  ).toBe('time/local-unavailable')
  expect(
    (
      await client.entries.create('org_local', {
        contextResource: 'project',
        contextId: 'project_local',
        workDate: '2026-02-30',
        durationMinutes: 60,
      })
    ).error?.code
  ).toBe('time/invalid-request')
  expect(api.createTimeEntry).not.toHaveBeenCalled()
})
it('does not permit a session to select another organization or worker', async () => {
  const client = timeLocal.createClient({ accessToken: 'local-session' })
  expect((await client.entries.list('org_other')).error?.code).toBe(
    'time/access-denied'
  )
  expect(
    (await client.entries.list('org_local', { workerId: 'user_other' })).error
      ?.code
  ).toBe('time/access-denied')
  expect(api.listTimeEntries).not.toHaveBeenCalled()
  verify.mockResolvedValue(null)
  expect((await client.timers.retrieve('org_local')).error?.code).toBe(
    'time/access-denied'
  )
  expect(api.currentTimer).not.toHaveBeenCalled()
})
it('maps timer lifecycle results and propagates persistence failures', async () => {
  const client = timeLocal.createClient({ actorUserId: 'user_local' })
  expect(await client.timers.retrieve('org_local')).toEqual({
    data: null,
    error: null,
  })
  api.startTimer.mockResolvedValue({
    data: { stopped: null, started: { ...row(), endedAt: null } },
    error: null,
  })
  expect(
    (
      await client.timers.start('org_local', {
        contextResource: 'project',
        contextId: 'project_local',
      })
    ).data?.started.source
  ).toBe('timer')
  api.stopTimer.mockResolvedValue({ data: row(), error: null })
  expect((await client.timers.stop('org_local')).data?.durationMinutes).toBe(60)
  api.currentTimer.mockResolvedValue({ data: row(), error: null })
  api.removeTimeEntry.mockResolvedValue({
    data: { id: 'te_local', deleted: true },
    error: null,
  })
  expect(await client.timers.discard('org_local')).toEqual({
    data: { object: 'time-entry', id: 'te_local', deleted: true },
    error: null,
  })
  api.listTimeEntries.mockResolvedValue({
    data: null,
    error: { code: 'projects/tenant-not-found', message: 'Tenant not found.' },
  })
  expect((await client.entries.list('org_local')).error?.code).toBe(
    'projects/tenant-not-found'
  )
})
it('maps timesheet dates, transitions and audit events to the existing service', async () => {
  const sheet = {
    id: 'ts_local',
    userId: 'user_local',
    periodStart: 1792886400,
    periodEnd: 1792972799,
    status: 'draft',
    submittedAt: null,
    decidedAt: null,
    decidedBy: null,
    note: null,
    createdAt: 1792886400,
    updatedAt: 1792886400,
  }
  const client = timeLocal.createClient({ actorUserId: 'user_local' })
  api.createTimesheet.mockResolvedValue({ data: sheet, error: null })
  expect(
    (
      await client.timesheets.create('org_local', {
        periodStart: '2026-10-25',
        periodEnd: '2026-10-25',
      })
    ).data
  ).toMatchObject({
    object: 'timesheet',
    workerId: 'user_local',
    periodStart: '2026-10-25',
    periodEnd: '2026-10-25',
  })
  expect(api.createTimesheet).toHaveBeenCalledWith('org_local', {
    userId: 'user_local',
    periodStart: 1792886400,
    periodEnd: 1792972799,
  })
  api.retrieveTimesheet.mockResolvedValue({ data: sheet, error: null })
  api.listTimesheets.mockResolvedValue({ data: [sheet], error: null })
  expect(
    (await client.timesheets.retrieve('org_local', sheet.id)).data?.id
  ).toBe(sheet.id)
  expect((await client.timesheets.list('org_local')).data?.data).toHaveLength(1)
  api.submitTimesheet.mockResolvedValue({
    data: { ...sheet, status: 'submitted' },
    error: null,
  })
  api.recallTimesheet.mockResolvedValue({ data: sheet, error: null })
  api.approveTimesheet.mockResolvedValue({
    data: { ...sheet, status: 'approved' },
    error: null,
  })
  api.rejectTimesheet.mockResolvedValue({
    data: { ...sheet, status: 'rejected', note: 'Please correct entries.' },
    error: null,
  })
  expect(
    (await client.timesheets.submit('org_local', sheet.id)).data?.status
  ).toBe('submitted')
  expect(api.submitTimesheet).toHaveBeenCalledWith('org_local', sheet.id, {
    userId: 'user_local',
  })
  expect(
    (await client.timesheets.recall('org_local', sheet.id)).data?.status
  ).toBe('draft')
  expect(
    (await client.timesheets.approve('org_local', sheet.id)).data?.status
  ).toBe('approved')
  expect(api.approveTimesheet).toHaveBeenCalledWith('org_local', sheet.id, {
    decidedBy: 'user_local',
    note: undefined,
  })
  expect(
    (
      await client.timesheets.reject('org_local', sheet.id, {
        rejectionReason: 'Please correct entries.',
      })
    ).data?.rejectionReason
  ).toBe('Please correct entries.')
  expect(api.rejectTimesheet).toHaveBeenCalledWith('org_local', sheet.id, {
    decidedBy: 'user_local',
    note: 'Please correct entries.',
  })
  api.listTimesheetEvents.mockResolvedValue({
    data: [
      {
        id: 'event_local',
        timesheetId: sheet.id,
        actorUserId: 'user_local',
        from: 'draft',
        to: 'submitted',
        note: null,
        createdAt: sheet.createdAt,
      },
    ],
    error: null,
  })
  expect(
    (await client.timesheetEvents.list('org_local', sheet.id)).data?.data[0]
  ).toMatchObject({
    object: 'timesheet-event',
    fromStatus: 'draft',
    toStatus: 'submitted',
  })
})
it('filters, paginates and summarizes persisted entries', async () => {
  const client = timeLocal.createClient({ actorUserId: 'user_local' })
  api.listTimeEntries.mockResolvedValue({
    data: [row(), { ...row(), id: 'te_second', durationMinutes: 30 }],
    error: null,
  })
  expect(
    (await client.entries.list('org_local', { limit: 1 })).data
  ).toMatchObject({ hasMore: true, data: [{ id: 'te_local' }] })
  expect(
    (
      await client.entries.list('org_local', {
        limit: 1,
        startingAfter: 'te_local',
      })
    ).data
  ).toMatchObject({ hasMore: false, data: [{ id: 'te_second' }] })
  expect(
    (await client.entries.list('org_local', { contextId: 'another_issue' }))
      .data?.data
  ).toEqual([])
  expect(
    (
      await client.summaries.retrieve('org_local', {
        from: '2026-10-25',
        to: '2026-10-25',
      })
    ).data
  ).toMatchObject({
    object: 'time-summary',
    totalMinutes: 90,
    byWorker: [{ key: 'user_local', minutes: 90 }],
    byDay: [{ key: '2026-10-25', minutes: 90 }],
  })
})
