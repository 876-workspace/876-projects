import { generateId } from '../../platform/ids.js'
import { z } from 'zod'
import {
  workCalendarSchema, workReminderSchema, workEventParticipantSchema, workRecurrenceRuleSchema, workEventResourceSchema,
  type WorkRecurrenceDraft,
} from '@876/projects/shared/work/index'
import type { WorkProvider, WorkRecordCaller } from './types.js'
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
  remindThrough?: number;
} = {}) {
  const records = (await repository.list(org, kind)).map((row) => schema.parse(row.data)).filter((value) => {
    const row = value as T & { userId?: string; ownerUserId?: string; calendarId?: string; status?: string;
      remindAt?: number | null;
      startAt?: number | null; endAt?: number | null; startDate?: string | null; endDate?: string | null;
      visibility?: string; context?: { service: string; resource: string; id: string } | null }
    const startAt = row.startAt ?? (row.startDate ? Date.parse(row.startDate) / 1000 : null)
    const endAt = row.endAt ?? (row.endDate ? Date.parse(row.endDate) / 1000 : null)
    return (!filter.userId || (row.userId ?? row.ownerUserId) === filter.userId) &&
      (!filter.calendarId || row.calendarId === filter.calendarId) && (!filter.status || row.status === filter.status) &&
      (!filter.visibility || row.visibility === filter.visibility) &&
      (!filter.from || endAt == null || endAt >= filter.from) &&
      (!filter.to || startAt == null || startAt <= filter.to) &&
      (filter.remindThrough === undefined || (row.remindAt != null && row.remindAt <= filter.remindThrough)) &&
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
    async set(org: string, id: string, input: WorkRecurrenceDraft, setBy?: string) {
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
        ].join(';'), createdBy: setBy ?? current.data.createdBy, createdAt: now(), updatedAt: now() })
      await save(org, 'recurrence_rule', rule)
      await update(org, kind, id, { recurrenceRuleId: rule.id }, schema)
      return ok(rule)
    },
    async clear(org: string, id: string) { return update(org, kind, id, { recurrenceRuleId: null }, schema) },
  }
}

/** Like Work, an event answers only to the record it belongs to. */
async function readEvent(org: string, id: string, caller: WorkRecordCaller) {
  const result = await read(org, 'event', id, workEventResourceSchema)
  if (result.error) return result
  const { context } = result.data
  return context?.service === caller.context.service && context.resource === caller.context.resource && context.id === caller.context.id
    ? result : fail('work/event-not-found')
}
async function primaryCalendar(org: string, userId: string) {
  return (await repository.list(org, 'calendar')).map((row) => workCalendarSchema.parse(row.data))
    .find((calendar) => calendar.isPrimary && calendar.ownerUserId === userId)
}
async function readReminder(org:string,id:string,caller:WorkRecordCaller | {actingUserId:string}) {
  const current = await read(org,'reminder',id,workReminderSchema)
  if (current.error) return current
  const {context,userId} = current.data
  const allowed = 'context' in caller ?
    context?.service===caller.context.service && context.resource===caller.context.resource && context.id===caller.context.id :
    caller.actingUserId===userId
  return allowed ? current : fail('work/reminder-not-found')
}

const reminderRules = recurrence('reminder',workReminderSchema)
const eventRules = recurrence('event', workEventResourceSchema)

const client: Client = {
  calendars: {
    async ensurePrimary(org, { userId, timeZone }) {
      const existing = await primaryCalendar(org, userId)
      if (existing) return ok(existing)
      const id = generateId('localWorkCalendar')
      await save(org, 'calendar', workCalendarSchema.parse({ object: 'calendar', id, uid: id, organizationId: org,
        ownerUserId: userId, name: 'Calendar', description: null, timeZone, visibility: 'PRIVATE', isPrimary: true,
        createdBy: userId, createdAt: now(), updatedAt: now() }))
      // Concurrent first creates all answer with the same, earliest calendar.
      return ok((await primaryCalendar(org, userId))!)
    },
  },
  events: {
    async list(org, filter, caller) {
      const result = await list(org, 'event', workEventResourceSchema, { ...filter, context: caller.context })
      return ok({ ...result.data, data: await Promise.all(result.data.data.map(hydrateEvent)) })
    },
    async retrieve(org, id, caller) {
      const result = await readEvent(org, id, caller)
      return result.error ? result : ok(await hydrateEvent(result.data))
    },
    async create(org, input, caller) {
      const calendar = await read(org, 'calendar', input.calendarId, workCalendarSchema)
      if (calendar.error || (calendar.data.visibility === 'PRIVATE' && calendar.data.ownerUserId !== input.createdBy))
        return fail('work/calendar-not-found')
      const id = generateId('localWorkEvent')
      return save(org, 'event', workEventResourceSchema.parse({ object: 'event', id, uid: id, organizationId: org,
        description: null, location: null, meetingUrl: null, status: 'CONFIRMED', busyStatus: 'BUSY',
        startAt: null, endAt: null, startDate: null, endDate: null, timeZone: null,
        recurrenceRuleId: null, recurrenceId: null, participants: [], ...input, context: caller.context,
        createdAt: now(), updatedAt: now() }))
    },
    async update(org, id, input, caller) {
      const current = await readEvent(org, id, caller)
      if (current.error) return current
      if (input.calendarId && !await repository.get(org, 'calendar', input.calendarId)) return fail('work/calendar-not-found')
      const result = await update(org, 'event', id, input, workEventResourceSchema)
      return result.error ? result : ok(await hydrateEvent(result.data))
    },
    async delete(org, id, _deletedBy, caller) {
      const current = await readEvent(org, id, caller)
      return current.error ? current : remove(org, 'event', id)
    },
    recurrence: {
      async retrieve(org, id, caller) {
        const current = await readEvent(org, id, caller)
        return current.error ? current : eventRules.retrieve(org, id)
      },
      async set(org, id, input, caller) {
        const current = await readEvent(org, id, caller)
        return current.error ? current : eventRules.set(org, id, input, caller.actingUserId)
      },
      async clear(org, id, caller) {
        const current = await readEvent(org, id, caller)
        return current.error ? current : eventRules.clear(org, id)
      },
    },
  },
  reminders: {
    async list(org, filter) {
      const result = await list(org, 'reminder', workReminderSchema, filter)
      if (!filter?.includeRecurrence) return result
      const data = await Promise.all(result.data.data.map(async (reminder) => {
        if (!reminder.recurrenceRuleId) return { ...reminder, recurrenceRule: null }
        const rule = await read(org, 'recurrence_rule', reminder.recurrenceRuleId, workRecurrenceRuleSchema)
        return { ...reminder, recurrenceRule: rule.data }
      }))
      return ok({ ...result.data, data })
    },
    retrieve: readReminder,
    create: (org, input) => save(org, 'reminder', workReminderSchema.parse({ object: 'reminder', id: generateId('localWorkReminder'), organizationId: org,
      context: null, note: null, channel: 'in-app', timeZone: null,
      recurrenceRuleId: null, status: 'SCHEDULED', sentAt: null, dismissedAt: null, ...input, createdAt: now(), updatedAt: now() })),
    async update(org,id,input,caller) {
      const current = await readReminder(org,id,caller)
      return current.error ? current : update(org,'reminder',id,input,workReminderSchema)
    },
    async delete(org,id,_deletedBy,caller) {
      const current = await readReminder(org,id,caller)
      return current.error ? current : remove(org,'reminder',id)
    },
    recurrence: {
      async retrieve(org,id,caller) {
        const current=await readReminder(org,id,caller)
        return current.error ? current : reminderRules.retrieve(org,id)
      },
      async set(org, id, input, caller) {
        const current=await readReminder(org,id,caller)
        return current.error ? current : reminderRules.set(org,id,input,caller.actingUserId)
      },
      async clear(org,id,caller) {
        const current=await readReminder(org,id,caller)
        return current.error ? current : reminderRules.clear(org,id)
      },
    },
  },
  eventParticipants: {
    async create(org, eventId, input, caller) {
      const event = await readEvent(org, eventId, caller)
      if (event.error) return event
      return save(org, 'event_participant', workEventParticipantSchema.parse({ object: 'event_participant', id: generateId('localWorkEventParticipant'), eventId,
        participantId: null, email: null, name: null, role: 'REQUIRED', status: 'NEEDS_ACTION', delegatedTo: null,
        delegatedFrom: null, respondedAt: null, ...input, createdAt: now(), updatedAt: now() }), eventId)
    },
    async update(org, eventId, id, input, caller) {
      const event = await readEvent(org, eventId, caller)
      return event.error ? event : update(org, 'event_participant', id, input, workEventParticipantSchema, eventId)
    },
    async delete(org, eventId, id, caller) {
      const event = await readEvent(org, eventId, caller)
      return event.error ? event : remove(org, 'event_participant', id, eventId)
    },
  },
}

export const workLocal: WorkProvider = {
  workClient: () => client,
  async ensurePrimaryCalendarId(org, userId) {
    const calendar = await client.calendars.ensurePrimary(org, { userId, timeZone: 'UTC' })
    return calendar.error ? workLocal.workErrorToProjects(calendar.error) : calendar.data.id
  },
  workErrorToProjects(error) {
    switch (error?.code) {
      case 'work/caller-required':
      case 'work/calendar-forbidden': return getError('projects/forbidden')
      case 'work/calendar-not-found': return getError('projects/event-not-found')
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
