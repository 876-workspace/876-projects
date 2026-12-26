import { beforeEach, afterEach, expect, it, vi } from 'vitest'
const { repository } = vi.hoisted(() => ({ repository: { get: vi.fn(), list: vi.fn(), save: vi.fn(), remove: vi.fn() } }))
vi.mock('./local.repository.js', () => ({ localWorkRepository: repository }))
import { workLocal } from './local.js'

let records: Map<string, { organizationId: string; kind: string; parentId?: string; data: object }>
beforeEach(() => {
  vi.clearAllMocks(); records = new Map()
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-25T12:00:00Z'))
  repository.save.mockImplementation(async (org, kind, id, data, parentId) => records.set(id, { organizationId: org, kind, parentId, data }))
  repository.get.mockImplementation(async (org, kind, id, parentId) => {
    const row = records.get(id)
    return row && row.organizationId === org && row.kind === kind && (!parentId || row.parentId === parentId) ? row : null
  })
  repository.list.mockImplementation(async (org, kind, parentId) => [...records.values()].filter((row) => row.organizationId === org && row.kind === kind && (!parentId || row.parentId === parentId)))
  repository.remove.mockImplementation(async (_org, _kind, id) => records.delete(id))
})
afterEach(() => vi.useRealTimers())

const record = { context: workLocal.projectsProjectWorkContext('prj_local') }
const acting = { ...record, actingUserId: 'user_local' }
const timed = { allDay: false as const, startAt: 1792929600, endAt: 1792933200, timeZone: 'UTC' }

it('persists primary calendars, events and reminders with tenant isolation', async () => {
  const client = workLocal.workClient()
  const calendarId = await workLocal.ensurePrimaryCalendarId('org_local', 'user_local') as string
  expect(await workLocal.ensurePrimaryCalendarId('org_local', 'user_local')).toBe(calendarId)
  expect(await workLocal.ensurePrimaryCalendarId('org_local', 'user_other')).not.toBe(calendarId)
  const event = await client.events.create('org_local', { calendarId, title: 'Planning', ...timed, createdBy: 'user_local' }, record)
  expect(event.error).toBeNull()
  const id = event.data!.id
  expect((await client.events.retrieve('org_other', id, record)).error?.code).toBe('work/event-not-found')
  expect((await client.events.update('org_other', id, { title: 'Cross tenant' }, acting)).error).not.toBeNull()
  expect((await client.events.list('org_local', {}, record)).data?.data).toHaveLength(1)
  expect((await client.events.update('org_local', id, { title: 'Updated' }, acting)).data?.title).toBe('Updated')
  const reminder = await client.reminders.create('org_local', { title: 'Review', userId: 'user_local', createdBy: 'user_local', remindAt: 1792929600, context: record.context }, acting)
  expect(reminder.error).toBeNull()
  expect((await client.reminders.list('org_local', { userId: 'user_other' })).data?.data).toEqual([])
  const elsewhere = { context: { ...record.context, id: 'other' }, actingUserId: 'user_local' }
  expect((await client.reminders.retrieve('org_local', reminder.data!.id, { actingUserId: 'user_other' })).error?.code).toBe('work/reminder-not-found')
  expect((await client.reminders.update('org_local', reminder.data!.id, { status: 'CANCELLED' }, elsewhere)).error?.code).toBe('work/reminder-not-found')
  expect((await client.reminders.delete('org_local', reminder.data!.id, 'user_local', elsewhere)).error?.code).toBe('work/reminder-not-found')
  expect((await client.reminders.retrieve('org_local', reminder.data!.id, { actingUserId: 'user_local' })).data?.title).toBe('Review')
  expect((await client.reminders.update('org_local', reminder.data!.id, { status: 'DISMISSED' }, acting)).data?.status).toBe('DISMISSED')
  expect((await client.reminders.delete('org_local', reminder.data!.id, 'user_local', acting)).data?.deleted).toBe(true)
  expect((await client.events.delete('org_local', id, 'user_local', record)).data?.deleted).toBe(true)
  expect((await client.events.retrieve('org_local', id, record)).error?.code).toBe('work/event-not-found')
})
it('answers for an event only to its own record, and refuses another person\'s calendar', async () => {
  const client = workLocal.workClient()
  const calendarId = await workLocal.ensurePrimaryCalendarId('org_local', 'user_local') as string
  const input = { calendarId, title: 'Planning', ...timed, createdBy: 'user_local' }
  expect((await client.events.create('org_local', { ...input, createdBy: 'user_other' }, record)).error?.code).toBe('work/calendar-not-found')
  const id = (await client.events.create('org_local', input, record)).data!.id
  const participant = (await client.eventParticipants.create('org_local', id, { kind: 'USER', participantId: 'user_local' }, acting)).data!
  const other = { context: workLocal.projectsProjectWorkContext('prj_other') }
  const changing = { ...other, actingUserId: 'user_local' }
  const refused = [
    await client.events.retrieve('org_local', id, other),
    await client.events.update('org_local', id, { title: 'Taken' }, changing),
    await client.events.delete('org_local', id, 'user_local', other),
    await client.events.recurrence.retrieve('org_local', id, other),
    await client.events.recurrence.set('org_local', id, { frequency: 'WEEKLY', timeZone: 'UTC' }, changing),
    await client.events.recurrence.clear('org_local', id, changing),
    await client.eventParticipants.create('org_local', id, { kind: 'USER', participantId: 'user_other' }, changing),
    await client.eventParticipants.update('org_local', id, participant.id, { status: 'ACCEPTED' }, changing),
    await client.eventParticipants.delete('org_local', id, participant.id, changing),
  ]
  expect(refused.map((result) => result.error?.code)).toEqual(refused.map(() => 'work/event-not-found'))
  expect((await client.events.list('org_local', {}, other)).data?.data).toEqual([])
  const kept = (await client.events.retrieve('org_local', id, record)).data!
  expect(kept.title).toBe('Planning')
  expect(kept.participants.map((row) => row.status)).toEqual(['NEEDS_ACTION'])
})
it('supports recurrence and event participants, binding participants to their parent event', async () => {
  const client = workLocal.workClient()
  const calendarId = await workLocal.ensurePrimaryCalendarId('org_local', 'user_local') as string
  const event = (await client.events.create('org_local', { calendarId, title: 'Planning', allDay: true, startDate: '2026-10-25', endDate: '2026-10-26', createdBy: 'user_local' }, record)).data!
  expect((await client.events.recurrence.retrieve('org_local', event.id, record)).data).toBeNull()
  expect((await client.events.recurrence.set('org_local', event.id, { frequency: 'WEEKLY', timeZone: 'UTC' }, acting)).data?.frequency).toBe('WEEKLY')
  expect((await client.events.recurrence.retrieve('org_local', event.id, record)).data?.frequency).toBe('WEEKLY')
  expect((await client.events.recurrence.clear('org_local', event.id, acting)).data?.recurrenceRuleId).toBeNull()
  const participant = await client.eventParticipants.create('org_local', event.id, { kind: 'USER', participantId: 'user_local' }, acting)
  expect(participant.data?.status).toBe('NEEDS_ACTION')
  expect((await client.eventParticipants.update('org_local', 'wrong-event', participant.data!.id, { status: 'ACCEPTED' }, acting)).error).not.toBeNull()
  expect((await client.eventParticipants.update('org_local', event.id, participant.data!.id, { status: 'ACCEPTED' }, acting)).data?.status).toBe('ACCEPTED')
  expect((await client.eventParticipants.delete('org_local', event.id, participant.data!.id, acting)).data?.deleted).toBe(true)
  const reminder = (await client.reminders.create('org_local', { title: 'Review', userId: 'user_local', createdBy: 'user_local', remindAt: 1792929600, context: record.context }, acting)).data!
  expect((await client.reminders.recurrence.set('org_local', reminder.id, { frequency: 'DAILY', timeZone: 'UTC' }, acting)).error).toBeNull()
  expect((await client.reminders.recurrence.retrieve('org_local', reminder.id, record)).data?.frequency).toBe('DAILY')
  expect((await client.reminders.recurrence.clear('org_local', reminder.id, acting)).data?.recurrenceRuleId).toBeNull()
})
