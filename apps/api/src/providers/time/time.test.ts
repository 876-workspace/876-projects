import { describe, expect, it, vi } from 'vitest'
import { create876TimeSessionClient } from './session.js'
import {
  createTimeEntryInputSchema,
  timeEntrySchema,
  timePreferencesSchema,
  timesheetSchema,
  updateTimeEntryInputSchema,
} from '@876/projects/shared/time/types'

const entry = {
  object: 'time-entry',
  id: 'tme_1',
  organizationId: 'org_1',
  workerId: 'user_1',
  workDate: '2026-09-21',
  startedAt: 100,
  endedAt: 160,
  durationMinutes: 1,
  source: 'manual',
  note: null,
  contextService: null,
  contextResource: null,
  contextId: null,
  parentContextResource: null,
  parentContextId: null,
  approvalStatus: 'draft',
  timesheetId: null,
  createdBy: 'user_1',
  createdAt: 100,
  updatedAt: 100,
} as const
const sheet = {
  object: 'timesheet',
  id: 'tms_1',
  organizationId: 'org_1',
  workerId: 'user_1',
  periodStart: '2026-09-21',
  periodEnd: '2026-09-27',
  status: 'draft',
  submittedAt: null,
  decidedAt: null,
  decidedBy: null,
  note: null,
  rejectionReason: null,
  createdAt: 100,
  updatedAt: 100,
} as const
const preferences = {
  object: 'time-preferences',
  organizationId: 'org_1',
  timeZone: 'America/Jamaica',
  weekStartsOn: 1,
  roundingIncrementMinutes: 0,
  approvalRequired: true,
  allowTimers: true,
  maxMinutesPerDay: 1440,
} as const
function client(data: unknown) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
    new Response(JSON.stringify({ data, error: null }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  )
  return {
    fetch,
    time: create876TimeSessionClient({
      baseUrl: 'https://time.test',
      apiKey: 'app_key',
      accessToken: 'access',
      fetch,
    }),
  }
}
function path(fetch: ReturnType<typeof vi.fn>) {
  return String(fetch.mock.calls[0]?.[0])
}

describe('@876/projects/shared/time/index', () => {
  it('lists entries at the canonical endpoint', async () => {
    const { fetch, time } = client({
      object: 'list',
      data: [entry],
      hasMore: false,
      url: '/entries',
    })
    const result = await time.entries.list('org_1', { workerId: 'user_1' })
    expect(result).toEqual({
      data: { object: 'list', data: [entry], hasMore: false, url: '/entries' },
      error: null,
    })
    expect(path(fetch)).toContain(
      '/v1/organizations/org_1/entries?workerId=user_1'
    )
  })
  it('retrieves an entry', async () => {
    const { fetch, time } = client(entry)
    expect(await time.entries.retrieve('org_1', 'tme_1')).toEqual({
      data: entry,
      error: null,
    })
    expect(path(fetch)).toContain('/entries/tme_1')
  })
  it('creates an entry', async () => {
    const { fetch, time } = client(entry)
    await time.entries.create('org_1', {
      workDate: '2026-09-21',
      durationMinutes: 30,
    })
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toEqual({
      workDate: '2026-09-21',
      durationMinutes: 30,
    })
  })
  it('updates an entry', async () => {
    const { fetch, time } = client(entry)
    await time.entries.update('org_1', 'tme_1', { note: 'Review' })
    expect(fetch.mock.calls[0]?.[1]?.method).toBe('PATCH')
  })
  it('deletes an entry', async () => {
    const { fetch, time } = client({
      object: 'time-entry',
      id: 'tme_1',
      deleted: true,
    })
    const result = await time.entries.delete('org_1', 'tme_1')
    expect(result.data).toEqual({
      object: 'time-entry',
      id: 'tme_1',
      deleted: true,
    })
    expect(fetch.mock.calls[0]?.[1]?.method).toBe('DELETE')
  })
  it('retrieves no current timer', async () => {
    const { time } = client(null)
    expect(await time.timers.retrieve('org_1')).toEqual({
      data: null,
      error: null,
    })
  })
  it('starts a timer', async () => {
    const { fetch, time } = client({
      stopped: null,
      started: {
        ...entry,
        endedAt: null,
        durationMinutes: null,
        source: 'timer',
      },
    })
    const result = await time.timers.start('org_1', {})
    expect(result.error).toBeNull()
    expect(path(fetch)).toContain('/timers/start')
  })
  it('stops a timer', async () => {
    const { fetch, time } = client(entry)
    await time.timers.stop('org_1')
    expect(path(fetch)).toContain('/timers/stop')
  })
  it('discards a timer', async () => {
    const { fetch, time } = client({
      object: 'time-entry',
      id: 'tme_1',
      deleted: true,
    })
    await time.timers.discard('org_1')
    expect(path(fetch)).toContain('/timers/discard')
  })
  it('lists timesheets', async () => {
    const { time } = client({
      object: 'list',
      data: [sheet],
      hasMore: false,
      url: '/timesheets',
    })
    expect((await time.timesheets.list('org_1')).data?.data).toEqual([sheet])
  })
  it('retrieves a timesheet', async () => {
    const { time } = client(sheet)
    expect((await time.timesheets.retrieve('org_1', 'tms_1')).data).toEqual(
      sheet
    )
  })
  it('creates a timesheet', async () => {
    const { fetch, time } = client(sheet)
    await time.timesheets.create('org_1', {
      periodStart: '2026-09-21',
      periodEnd: '2026-09-27',
    })
    expect(fetch.mock.calls[0]?.[1]?.method).toBe('POST')
  })
  it('submits a timesheet', async () => {
    const { fetch, time } = client({ ...sheet, status: 'submitted' })
    await time.timesheets.submit('org_1', 'tms_1')
    expect(path(fetch)).toContain('/timesheets/tms_1/submit')
  })
  it('recalls a timesheet', async () => {
    const { fetch, time } = client(sheet)
    await time.timesheets.recall('org_1', 'tms_1')
    expect(path(fetch)).toContain('/recall')
  })
  it('approves a timesheet', async () => {
    const { fetch, time } = client({ ...sheet, status: 'approved' })
    await time.timesheets.approve('org_1', 'tms_1')
    expect(path(fetch)).toContain('/approve')
  })
  it('rejects a timesheet', async () => {
    const { fetch, time } = client({ ...sheet, status: 'rejected' })
    await time.timesheets.reject('org_1', 'tms_1', {
      rejectionReason: 'Missing notes',
    })
    expect(path(fetch)).toContain('/reject')
  })
  it('lists timesheet events', async () => {
    const event = {
      object: 'timesheet-event',
      id: 'tse_1',
      organizationId: 'org_1',
      timesheetId: 'tms_1',
      actorUserId: 'user_2',
      fromStatus: 'submitted',
      toStatus: 'approved',
      note: null,
      createdAt: 100,
    }
    const { time } = client({
      object: 'list',
      data: [event],
      hasMore: false,
      url: '/events',
    })
    expect(
      (await time.timesheetEvents.list('org_1', 'tms_1')).data?.data
    ).toEqual([event])
  })
  it('retrieves a summary', async () => {
    const summary = {
      object: 'time-summary',
      from: '2026-09-01',
      to: '2026-09-30',
      totalMinutes: 30,
      byWorker: [],
      byDay: [],
      byContext: [],
      byStatus: [],
    }
    const { time } = client(summary)
    expect(
      (
        await time.summaries.retrieve('org_1', {
          from: '2026-09-01',
          to: '2026-09-30',
        })
      ).data
    ).toEqual(summary)
  })
  it('retrieves preferences', async () => {
    const { time } = client(preferences)
    expect((await time.preferences.retrieve('org_1')).data).toEqual(preferences)
  })
  it('updates preferences', async () => {
    const { fetch, time } = client({ ...preferences, allowTimers: false })
    await time.preferences.update('org_1', { allowTimers: false })
    expect(fetch.mock.calls[0]?.[1]?.method).toBe('PATCH')
  })
  it('returns invalid response for malformed entry payloads', async () => {
    const { time } = client({ ...entry, durationMinutes: '30' })
    expect((await time.entries.retrieve('org_1', 'tme_1')).error?.code).toBe(
      'time/invalid-response'
    )
  })
  it('returns invalid response for malformed envelopes', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ value: entry }), { status: 200 })
      )
    const time = create876TimeSessionClient({
      baseUrl: 'https://time.test',
      apiKey: 'key',
      accessToken: 'token',
      fetch,
    })
    expect((await time.entries.retrieve('org_1', 'tme_1')).error?.code).toBe(
      'time/invalid-response'
    )
  })
  it('returns not configured without an access token', async () => {
    const time = create876TimeSessionClient({
      baseUrl: 'https://time.test',
      apiKey: 'key',
    })
    expect((await time.entries.retrieve('org_1', 'tme_1')).error?.code).toBe(
      'time/not-configured'
    )
  })
  it('rejects actor identity in create input', () => {
    expect(
      createTimeEntryInputSchema.safeParse({
        workDate: '2026-09-21',
        durationMinutes: 30,
        createdBy: 'user_9',
      }).success
    ).toBe(false)
  })
  it('rejects userId in create input', () => {
    expect(
      createTimeEntryInputSchema.safeParse({
        workDate: '2026-09-21',
        durationMinutes: 30,
        userId: 'user_9',
      }).success
    ).toBe(false)
  })
  it('rejects decidedBy in update input', () => {
    expect(
      updateTimeEntryInputSchema.safeParse({ note: 'x', decidedBy: 'user_9' })
        .success
    ).toBe(false)
  })
  it('validates complete entry resources', () => {
    expect(timeEntrySchema.safeParse(entry).success).toBe(true)
  })
  it('rejects malformed timesheets', () => {
    expect(
      timesheetSchema.safeParse({ ...sheet, periodStart: 123 }).success
    ).toBe(false)
  })
  it('rejects malformed preferences', () => {
    expect(
      timePreferencesSchema.safeParse({
        ...preferences,
        roundingIncrementMinutes: 7,
      }).success
    ).toBe(false)
  })
})
