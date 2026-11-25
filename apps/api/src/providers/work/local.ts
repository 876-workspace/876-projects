import { generateId } from '../../platform/ids.js'
import { z } from 'zod'
import {
  workCalendarSchema, workReminderSchema, workEventParticipantSchema, workRecurrenceRuleSchema, workEventResourceSchema,
  type WorkRecurrenceDraft,
} from '@876/projects/shared/work/index'
import type { WorkProvider } from './types.js'
import { localWorkRepository as repository, type LocalWorkKind } from './local.repository.js'
import { localSuccess as ok, localFailure as fail } from '../local-result.js'
import { getError } from '../../http/errors.js'

const now = () => Math.floor(Date.now() / 1000)
type Client = ReturnType<WorkProvider['workClient']>

async function hydrateEvent(event: z.infer<typeof workEventResourceSchema>) {
  const participants = await repository.list(event.organizationId, 'event_participant', event.id)
  return { ...event, participants: participants.map((row) => workEventParticipantSchema.parse(row.data)) }
}
async function read<T>(org: string, kind: LocalWorkKind, id: string, schema: z.ZodType<T>, parent?: string) {
  const row = await repository.get(org, kind, id, parent)
  return row ? ok(schema.parse(row.data)) : fail(`work/${kind.replaceAll('_', '-')}-not-found`)
}
async function list<T extends { id: string }>(org: string, kind: LocalWorkKind, schema: z.ZodType<T>, filter: {
  limit?: number; startingAfter?: string; endingBefore?: string; context?: { service: string; resource: string; id: string };
  userId?: string; calendarId?: string; status?: string; visibility?: string; from?: number; to?: number;
} = {}) {
  const records = (await repository.list(org, kind)).map((row) => schema.parse(row.data)).filter((value) => {
    const row = value as T & { userId?: string; ownerUserId?: string; calendarId?: string; status?: string;
      startAt?: number | null; endAt?: number | null; startDate?: string | null; endDate?: string | null;
      visibility?: string; context?: { service: string; resource: string; id: string } | null }
    const startAt = row.startAt ?? (row.startDate ? Date.parse(row.startDate) / 1000 : null)
    const endAt = row.endAt ?? (row.endDate ? Date.parse(row.endDate) / 1000 : null)
    return (!filter.userId || (row.userId ?? row.ownerUserId) === filter.userId) &&
      (!filter.calendarId || row.calendarId === filter.calendarId) && (!filter.status || row.status === filter.status) &&
      (!filter.visibility || row.visibility === filter.visibility) &&
      (!filter.from || endAt == null || endAt >= filter.from) &&
      (!filter.to || startAt == null || startAt <= filter.to) &&
      (!filter.context || (row.context?.service === filter.context.service && row.context.resource === filter.context.resource && row.context.id === filter.context.id))
  })
  const start = filter.startingAfter ? records.findIndex((row) => row.id === filter.startingAfter) + 1 : 0
  const end = filter.endingBefore ? records.findIndex((row) => row.id === filter.endingBefore) : records.length
  const limit = Math.max(1, Math.min(filter.limit ?? 100, 100))
  const data = records.slice(start, end).slice(0, limit)
  return ok({ object: 'list' as const, data, has_more: start + data.length < end, total_count: records.length, url: `/local/${kind}` })
}
async function save<T extends { id: string }>(org: string, kind: LocalWorkKind, value: T, parent?: string) {
  await repository.save(org, kind, value.id, value, parent)
  return ok(value)
}
async function update<T extends { id: string }>(org: string, kind: LocalWorkKind, id: string, input: object, schema: z.ZodType<T>, parent?: string) {
  const current = await read(org, kind, id, schema, parent)
  if (current.error) return current
  return save(org, kind, schema.parse({ ...current.data, ...input, updatedAt: now() }), parent)
}
async function remove<K extends LocalWorkKind>(org: string, kind: K, id: string, parent?: string) {
  if (!await repository.get(org, kind, id, parent)) return fail(`work/${kind.replaceAll('_', '-')}-not-found`)
  await repository.remove(org, kind, id, parent)
  return ok({ object: kind, id, deleted: true as const })
}

function recurrence<T extends { id: string; recurrenceRuleId: string | null; createdBy: string }>(kind: 'event' | 'reminder', schema: z.ZodType<T>) {
  return {
    async retrieve(org: string, id: string) {
      const current = await read(org, kind, id, schema)
      if (current.error) return current
      return current.data.recurrenceRuleId ? read(org, 'recurrence_rule', current.data.recurrenceRuleId, workRecurrenceRuleSchema) : ok(null)
    },
    async set(org: string, id: string, input: WorkRecurrenceDraft) {
      const current = await read(org, kind, id, schema)
      if (current.error) return current
      const rule = workRecurrenceRuleSchema.parse({ object: 'recurrence_rule', id: current.data.recurrenceRuleId ?? generateId('localWorkRecurrenceRule'),
        organizationId: org, interval: 1, byDay: [], byMonthDay: [], byMonth: [], count: null, untilAt: null, weekStart: null,
        ...input, rrule: [
          `FREQ=${input.frequency}`, `INTERVAL=${input.interval ?? 1}`,
          ...(input.byDay?.length ? [`BYDAY=${input.byDay.join(',')}`] : []),
          ...(input.byMonthDay?.length ? [`BYMONTHDAY=${input.byMonthDay.join(',')}`] : []),
          ...(input.byMonth?.length ? [`BYMONTH=${input.byMonth.join(',')}`] : []),
          ...(input.count ? [`COUNT=${input.count}`] : []),
          ...(input.untilAt ? [`UNTIL=${new Date(input.untilAt * 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`] : []),
          ...(input.weekStart ? [`WKST=${input.weekStart}`] : []),
        ].join(';'), createdBy: current.data.createdBy, createdAt: now(), updatedAt: now() })
      await save(org, 'recurrence_rule', rule)
      await update(org, kind, id, { recurrenceRuleId: rule.id }, schema)
      return ok(rule)
    },
    async clear(org: string, id: string) { return update(org, kind, id, { recurrenceRuleId: null }, schema) },
  }
}

const client: Client = {
  calendars: {
    list: (org, filter) => list(org, 'calendar', workCalendarSchema, filter),
    async create(org, input) {
      const id = generateId('localWorkCalendar')
      return save(org, 'calendar', workCalendarSchema.parse({ object: 'calendar', id, uid: id, organizationId: org,
        ownerUserId: null, description: null, visibility: 'ORGANIZATION', isPrimary: false, ...input, createdAt: now(), updatedAt: now() }))
    },
  },
  events: {
    async list(org, filter) {
      const result = await list(org, 'event', workEventResourceSchema, filter)
      return ok({ ...result.data, data: await Promise.all(result.data.data.map(hydrateEvent)) })
    },
    async retrieve(org, id) {
      const result = await read(org, 'event', id, workEventResourceSchema)
      return result.error ? result : ok(await hydrateEvent(result.data))
    },
    async create(org, input) {
      if (!await repository.get(org, 'calendar', input.calendarId)) return fail('work/calendar-not-found')
      const id = generateId('localWorkEvent')
      return save(org, 'event', workEventResourceSchema.parse({ object: 'event', id, uid: id, organizationId: org,
        context: null, description: null, location: null, meetingUrl: null, status: 'CONFIRMED', busyStatus: 'BUSY',
        startAt: null, endAt: null, startDate: null, endDate: null, timeZone: null,
        recurrenceRuleId: null, recurrenceId: null, participants: [], ...input, createdAt: now(), updatedAt: now() }))
    },
    async update(org, id, input) {
      if (input.calendarId && !await repository.get(org, 'calendar', input.calendarId)) return fail('work/calendar-not-found')
      const result = await update(org, 'event', id, input, workEventResourceSchema)
      return result.error ? result : ok(await hydrateEvent(result.data))
    },
    delete: (org, id) => remove(org, 'event', id),
    recurrence: recurrence('event', workEventResourceSchema),
  },
  reminders: {
    list: (org, filter) => list(org, 'reminder', workReminderSchema, filter),
    retrieve: (org, id) => read(org, 'reminder', id, workReminderSchema),
    create: (org, input) => save(org, 'reminder', workReminderSchema.parse({ object: 'reminder', id: generateId('localWorkReminder'), organizationId: org,
      context: null, note: null, remindAt: null, offsetMinutesBeforeDue: null, channel: 'in-app', timeZone: null,
      recurrenceRuleId: null, status: 'SCHEDULED', sentAt: null, dismissedAt: null, ...input, createdAt: now(), updatedAt: now() })),
    update: (org, id, input) => update(org, 'reminder', id, input, workReminderSchema),
    delete: (org, id) => remove(org, 'reminder', id),
    recurrence: recurrence('reminder', workReminderSchema),
  },
  eventParticipants: {
    async create(org, eventId, input) {
      if (!await repository.get(org, 'event', eventId)) return fail('work/event-not-found')
      return save(org, 'event_participant', workEventParticipantSchema.parse({ object: 'event_participant', id: generateId('localWorkEventParticipant'), eventId,
        participantId: null, email: null, name: null, role: 'REQUIRED', status: 'NEEDS_ACTION', delegatedTo: null,
        delegatedFrom: null, respondedAt: null, ...input, createdAt: now(), updatedAt: now() }), eventId)
    },
    update: (org, eventId, id, input) => update(org, 'event_participant', id, input, workEventParticipantSchema, eventId),
    delete: (org, eventId, id) => remove(org, 'event_participant', id, eventId),
  },
}

export const workLocal: WorkProvider = {
  workClient: () => client,
  async resolveProjectsCalendarId(org, createdBy) {
    // Deterministic ID and upsert make concurrent first creates converge.
    const id = `local-calendar-${org}`
    if (!await repository.get(org, 'calendar', id)) await save(org, 'calendar', workCalendarSchema.parse({
      object: 'calendar', id, uid: id, organizationId: org, ownerUserId: null, name: 'Projects', description: null,
      timeZone: 'UTC', visibility: 'ORGANIZATION', isPrimary: false, createdBy, createdAt: now(), updatedAt: now(),
    }))
    return id
  },
  workErrorToProjects(error) {
    switch (error?.code) {
      case 'work/event-not-found': return getError('projects/event-not-found')
      case 'work/reminder-not-found': return getError('projects/reminder-not-found')
      case 'work/event-participant-not-found': return getError('projects/attendee-not-found')
      default: return getError('projects/internal-error')
    }
  },
  projectsIssueWorkContext: (id) => ({ service: 'projects', resource: 'issue', id }),
  projectsGoalWorkContext: (id) => ({ service: 'projects', resource: 'goal', id }),
  projectsEventWorkContext: (id) => ({ service: 'projects', resource: 'event', id }),
  projectsProjectWorkContext: (id) => ({ service: 'projects', resource: 'project', id }),
}
