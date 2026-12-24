import { beforeEach, afterEach, expect, it, vi } from 'vitest'
const { repository } = vi.hoisted(() => ({
  repository: { get: vi.fn(), list: vi.fn(), save: vi.fn(), remove: vi.fn() },
}))
vi.mock('./local.repository.js', () => ({ localWorkRepository: repository }))
import { workLocal } from './local.js'

let records: Map<
  string,
  { organizationId: string; kind: string; parentId?: string; data: object }
>
beforeEach(() => {
  vi.clearAllMocks()
  records = new Map()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-25T12:00:00Z'))
  repository.save.mockImplementation(async (org, kind, id, data, parentId) =>
    records.set(id, { organizationId: org, kind, parentId, data })
  )
  repository.get.mockImplementation(async (org, kind, id, parentId) => {
    const row = records.get(id)
    return row &&
      row.organizationId === org &&
      row.kind === kind &&
      (!parentId || row.parentId === parentId)
      ? row
      : null
  })
  repository.list.mockImplementation(async (org, kind, parentId) =>
    [...records.values()].filter(
      (row) =>
        row.organizationId === org &&
        row.kind === kind &&
        (!parentId || row.parentId === parentId)
    )
  )
  repository.remove.mockImplementation(async (_org, _kind, id) =>
    records.delete(id)
  )
})
afterEach(() => vi.useRealTimers())

it('persists calendars, events and reminders with tenant isolation and context filters', async () => {
  const client = workLocal.workClient()
  const calendarId = await workLocal.resolveProjectsCalendarId(
    'org_local',
    'user_local'
  )
  expect(
    await workLocal.resolveProjectsCalendarId('org_local', 'user_local')
  ).toBe(calendarId)
  expect((await client.calendars.list('org_local')).data?.data).toHaveLength(1)
  const another = await client.calendars.create('org_local', {
    name: 'Planning',
    timeZone: 'UTC',
    createdBy: 'user_local',
  })
  expect(another.data?.name).toBe('Planning')
  const context = workLocal.projectsIssueWorkContext('issue_local')
  const event = await client.events.create('org_local', {
    calendarId: calendarId as string,
    title: 'Planning',
    allDay: false,
    startAt: 1792929600,
    endAt: 1792933200,
    timeZone: 'UTC',
    createdBy: 'user_local',
    context,
  })
  expect(event.error).toBeNull()
  const id = event.data!.id
  expect((await client.events.retrieve('org_other', id)).error?.code).toBe(
    'work/event-not-found'
  )
  expect(
    (await client.events.update('org_other', id, { title: 'Cross tenant' }))
      .error
  ).not.toBeNull()
  expect(
    (await client.events.list('org_local', { context })).data?.data
  ).toHaveLength(1)
  expect(
    (
      await client.events.list('org_local', {
        context: { ...context, id: 'different' },
      })
    ).data?.data
  ).toEqual([])
  expect(
    (await client.events.update('org_local', id, { title: 'Updated' })).data
      ?.title
  ).toBe('Updated')
  const reminder = await client.reminders.create('org_local', {
    title: 'Review',
    userId: 'user_local',
    createdBy: 'user_local',
    remindAt: 1792929600,
  })
  expect(reminder.error).toBeNull()
  expect(
    (await client.reminders.list('org_local', { userId: 'user_other' })).data
      ?.data
  ).toEqual([])
  expect(
    (await client.reminders.retrieve('org_local', reminder.data!.id)).data
      ?.title
  ).toBe('Review')
  expect(
    (
      await client.reminders.update('org_local', reminder.data!.id, {
        status: 'DISMISSED',
      })
    ).data?.status
  ).toBe('DISMISSED')
  expect(
    (
      await client.reminders.delete(
        'org_local',
        reminder.data!.id,
        'user_local'
      )
    ).data?.deleted
  ).toBe(true)
  expect(
    (await client.events.delete('org_local', id, 'user_local')).data?.deleted
  ).toBe(true)
  expect((await client.events.retrieve('org_local', id)).error?.code).toBe(
    'work/event-not-found'
  )
})
it('supports recurrence and event participants, binding participants to their parent event', async () => {
  const client = workLocal.workClient()
  const calendarId = (await workLocal.resolveProjectsCalendarId(
    'org_local',
    'user_local'
  )) as string
  const event = (
    await client.events.create('org_local', {
      calendarId,
      title: 'Planning',
      allDay: true,
      startDate: '2026-10-25',
      endDate: '2026-10-26',
      createdBy: 'user_local',
    })
  ).data!
  expect(
    (await client.events.recurrence.retrieve('org_local', event.id)).data
  ).toBeNull()
  expect(
    (
      await client.events.recurrence.set('org_local', event.id, {
        frequency: 'WEEKLY',
        timeZone: 'UTC',
      })
    ).data?.frequency
  ).toBe('WEEKLY')
  expect(
    (await client.events.recurrence.retrieve('org_local', event.id)).data
      ?.frequency
  ).toBe('WEEKLY')
  expect(
    (await client.events.recurrence.clear('org_local', event.id)).data
      ?.recurrenceRuleId
  ).toBeNull()
  const participant = await client.eventParticipants.create(
    'org_local',
    event.id,
    { kind: 'USER', participantId: 'user_local' }
  )
  expect(participant.data?.status).toBe('NEEDS_ACTION')
  expect(
    (
      await client.eventParticipants.update(
        'org_local',
        'wrong-event',
        participant.data!.id,
        { status: 'ACCEPTED' }
      )
    ).error
  ).not.toBeNull()
  expect(
    (
      await client.eventParticipants.update(
        'org_local',
        event.id,
        participant.data!.id,
        { status: 'ACCEPTED' }
      )
    ).data?.status
  ).toBe('ACCEPTED')
  expect(
    (
      await client.eventParticipants.delete(
        'org_local',
        event.id,
        participant.data!.id
      )
    ).data?.deleted
  ).toBe(true)
  const reminder = (
    await client.reminders.create('org_local', {
      title: 'Review',
      userId: 'user_local',
      createdBy: 'user_local',
      remindAt: 1792929600,
    })
  ).data!
  expect(
    (
      await client.reminders.recurrence.set('org_local', reminder.id, {
        frequency: 'DAILY',
        timeZone: 'UTC',
      })
    ).error
  ).toBeNull()
  expect(
    (await client.reminders.recurrence.retrieve('org_local', reminder.id)).data
      ?.frequency
  ).toBe('DAILY')
  expect(
    (await client.reminders.recurrence.clear('org_local', reminder.id)).data
      ?.recurrenceRuleId
  ).toBeNull()
})
