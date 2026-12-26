import type {
  WorkActingCaller,
  WorkEventResource,
  WorkRecordCaller,
  WorkRecurrenceDraft,
  WorkRecurrenceRule,
  WorkReminder,
} from '../../providers/work/types.js'

import { getError, type ProjectsError } from '../../http/errors.js'
import { toClientError } from '../../http/result.js'
import { providers } from '../../providers/index.js'
const projectsEventWorkContext = (
  ...args: Parameters<typeof providers.work.projectsEventWorkContext>
) => providers.work.projectsEventWorkContext(...args)
const projectsIssueWorkContext = (
  ...args: Parameters<typeof providers.work.projectsIssueWorkContext>
) => providers.work.projectsIssueWorkContext(...args)
const projectsGoalWorkContext = (
  ...args: Parameters<typeof providers.work.projectsGoalWorkContext>
) => providers.work.projectsGoalWorkContext(...args)
const projectsProjectWorkContext = (
  ...args: Parameters<typeof providers.work.projectsProjectWorkContext>
) => providers.work.projectsProjectWorkContext(...args)
const ensurePrimaryCalendarId = (
  ...args: Parameters<typeof providers.work.ensurePrimaryCalendarId>
) => providers.work.ensurePrimaryCalendarId(...args)
const workClient = (...args: Parameters<typeof providers.work.workClient>) =>
  providers.work.workClient(...args)
const workErrorToProjects = (
  ...args: Parameters<typeof providers.work.workErrorToProjects>
) => providers.work.workErrorToProjects(...args)
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import { listActiveAgentSessions } from '../agent-sessions/agent-session.service.js'
import { resolveAgentWorkState } from '../agent-sessions/agent-session.work-state.js'
import * as tenants from '../tenants/index.js'
import { listVisibleWorkflowStates } from '../work-structure/index.js'
import * as repository from './calendar.repository.js'
import {
  buildAgenda,
  compareAgentStates,
  emptySectionStates,
  safeTimeZone,
  sectionStateFor,
  startOfLocalDay,
  toTodayIssue,
} from './calendar.my-work-today.js'
import type {
  CalendarIssueRow,
  UpdateEventLinkParams,
} from './calendar.repository.js'
import {
  expandOccurrences,
  nextOccurrence,
  type RecurrenceRule,
} from './recurrence.js'
import {
  serializeDueReminder,
  serializeReminder,
  serializeWorkAttendee,
  serializeWorkEvent,
  workReminderTarget,
  workRuleToRecurrenceRule,
  type CalendarEntryKind,
  type ProjectEventLinkRow,
  type SerializedAttendee,
  type SerializedCalendar,
  type SerializedCalendarEntry,
  type SerializedDueReminder,
  type SerializedEvent,
  type SerializedMyWork,
  type SerializedMyWorkAgentIssue,
  type SerializedMyWorkIssue,
  type SerializedMyWorkSection,
  type SerializedReminder,
} from './calendar.serializers.js'
import type {
  AddAttendeeBody,
  CalendarQuery,
  CreateEventBody,
  CreateReminderBody,
  ListEventsQuery,
  RespondAttendeeBody,
  UpdateEventBody,
  UpdateReminderBody,
} from './calendar.schemas.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

type TenantResolution =
  | { tenant: { id: string }; error: null }
  | { tenant: null; error: ProjectsError }

/** Work answers an event call only for the record the event belongs to. */
function eventRecord(projectId: string): WorkRecordCaller {
  return { context: projectsProjectWorkContext(projectId) }
}

/** A change also names the signed-in person who makes it. */
function eventChange(
  projectId: string,
  actingUserId: string
): WorkActingCaller {
  return { ...eventRecord(projectId), actingUserId }
}

async function resolveTenant(
  organizationId: string
): Promise<TenantResolution> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenant: null, error: getError('projects/tenant-not-found') }
  return { tenant, error: null }
}

function eventRecurrenceRule(event: SerializedEvent): RecurrenceRule | null {
  if (!event.recurrence) return null
  return {
    freq: event.recurrence.freq as RecurrenceRule['freq'],
    interval: event.recurrence.interval,
    byWeekday: event.recurrence.byWeekday,
    until: event.recurrence.until,
    count: event.recurrence.count,
    startsAt: event.startsAt,
    durationSeconds:
      event.endsAt === null ? null : Math.max(0, event.endsAt - event.startsAt),
  }
}

type RecurrencePatch = {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly'
  interval?: number | null
  byWeekday?: number[] | null
  until?: number | null
  count?: number | null
}

const PROJECTS_FREQUENCY_TO_WORK = {
  daily: 'DAILY',
  weekly: 'WEEKLY',
  monthly: 'MONTHLY',
  yearly: 'YEARLY',
} as const

const PROJECT_WEEKDAY_TO_WORK_DAY = [
  'SU',
  'MO',
  'TU',
  'WE',
  'TH',
  'FR',
  'SA',
] as const

function workContextForTarget(target: {
  issueId?: string | null
  goalId?: string | null
  eventId?: string | null
}) {
  if (target.issueId) return projectsIssueWorkContext(target.issueId)
  if (target.goalId) return projectsGoalWorkContext(target.goalId)
  if (target.eventId) return projectsEventWorkContext(target.eventId)
  return undefined
}

// Work requires a title while Projects reminders never had one. The title is
// derived deterministically from the reminder target and never surfaces in
// the Projects contract.
function reminderTitleForTarget(target: {
  issueId?: string | null
  goalId?: string | null
  eventId?: string | null
}): string {
  if (target.issueId) return 'Issue reminder'
  if (target.goalId) return 'Goal reminder'
  if (target.eventId) return 'Event reminder'
  return 'Projects reminder'
}

function workDaysFromPatch(
  byWeekday: number[] | null | undefined,
  fallback: WorkRecurrenceRule | null
): WorkRecurrenceDraft['byDay'] | undefined {
  if (byWeekday === undefined)
    return fallback && fallback.byDay.length > 0 ? fallback.byDay : undefined
  if (byWeekday === null) return undefined
  return byWeekday.map((day) => PROJECT_WEEKDAY_TO_WORK_DAY[day])
}

function toWorkRecurrenceDraft(
  input: RecurrencePatch,
  fallback: WorkRecurrenceRule | null = null
): WorkRecurrenceDraft {
  return {
    frequency: PROJECTS_FREQUENCY_TO_WORK[input.freq],
    interval:
      input.interval === undefined || input.interval === null
        ? (fallback?.interval ?? 1)
        : input.interval,
    ...(workDaysFromPatch(input.byWeekday, fallback) === undefined
      ? {}
      : { byDay: workDaysFromPatch(input.byWeekday, fallback) }),
    ...(input.until === undefined
      ? fallback
        ? { untilAt: fallback.untilAt }
        : {}
      : { untilAt: input.until }),
    ...(input.count === undefined
      ? fallback
        ? { count: fallback.count }
        : {}
      : { count: input.count }),
    timeZone: fallback?.timeZone ?? 'UTC',
  }
}

type WorkReminderPage =
  | { reminders: WorkReminder[]; error: null }
  | { reminders: null; error: ProjectsError }

async function listProjectReminders(
  organizationId: string,
  filter: { userId?: string; status?: WorkReminder['status'] } = {}
): Promise<WorkReminderPage> {
  const output: WorkReminder[] = []
  let startingAfter: string | undefined
  for (let page = 0; page < 20; page += 1) {
    const result = await workClient().reminders.list(organizationId, {
      ...(filter.userId ? { userId: filter.userId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      limit: 100,
      ...(startingAfter ? { startingAfter } : {}),
    })
    if (result.error)
      return { reminders: null, error: workErrorToProjects(result.error) }
    for (const reminder of result.data.data) {
      if (reminder.context?.service === 'projects') output.push(reminder)
    }
    if (!result.data.has_more) return { reminders: output, error: null }
    const last = result.data.data.at(-1)
    if (!last)
      return { reminders: null, error: getError('projects/internal-error') }
    startingAfter = last.id
  }
  return { reminders: null, error: getError('projects/internal-error') }
}

type WorkRuleResult =
  | { rule: WorkRecurrenceRule | null; error: null }
  | { rule: null; error: ProjectsError }

async function retrieveWorkRule(
  organizationId: string,
  reminderId: string
): Promise<WorkRuleResult> {
  const result = await workClient().reminders.recurrence.retrieve(
    organizationId,
    reminderId
  )
  if (result.error)
    return { rule: null, error: workErrorToProjects(result.error) }
  return { rule: result.data, error: null }
}

async function retrieveWorkEventRule(
  organizationId: string,
  eventId: string,
  projectId: string
): Promise<WorkRuleResult> {
  const result = await workClient().events.recurrence.retrieve(
    organizationId,
    eventId,
    eventRecord(projectId)
  )
  if (result.error)
    return { rule: null, error: workErrorToProjects(result.error) }
  return { rule: result.data, error: null }
}

function belongsToProjectEvent(
  event: WorkEventResource,
  link: ProjectEventLinkRow
): boolean {
  const context = event.context
  return (
    context?.service === 'projects' &&
    context.resource === 'project' &&
    context.id === link.projectId
  )
}

async function serializeProjectWorkEvent(
  organizationId: string,
  event: WorkEventResource,
  link: ProjectEventLinkRow
): Promise<ServiceResult<SerializedEvent>> {
  const rule = await retrieveWorkEventRule(
    organizationId,
    event.id,
    link.projectId
  )
  if (rule.error) return { data: null, error: rule.error }
  return { data: serializeWorkEvent(event, link, rule.rule), error: null }
}

async function findProjectWorkEvent(
  organizationId: string,
  tenantId: string,
  eventId: string
): Promise<
  | { event: WorkEventResource; link: ProjectEventLinkRow; error: null }
  | { event: null; link: null; error: ProjectsError }
> {
  const link = await repository.retrieveEventLink(tenantId, eventId)
  if (!link)
    return {
      event: null,
      link: null,
      error: getError('projects/event-not-found'),
    }
  const result = await workClient().events.retrieve(
    organizationId,
    eventId,
    eventRecord(link.projectId)
  )
  if (result.error)
    return { event: null, link: null, error: workErrorToProjects(result.error) }
  if (!belongsToProjectEvent(result.data, link))
    return {
      event: null,
      link: null,
      error: getError('projects/event-not-found'),
    }
  return { event: result.data, link, error: null }
}

function dateOnlyFromUnixSeconds(value: number): string {
  return new Date(value * 1000).toISOString().slice(0, 10)
}

function unixSecondsFromDateOnly(value: string): number {
  return Math.floor(new Date(`${value}T00:00:00.000Z`).getTime() / 1000)
}

function workEventTiming(input: {
  startsAt: number
  endsAt?: number | null
  allDay?: boolean
}) {
  if (input.allDay) {
    const startDate = dateOnlyFromUnixSeconds(input.startsAt)
    const endDate = dateOnlyFromUnixSeconds(
      input.endsAt ?? input.startsAt + 86400
    )
    return { allDay: true as const, startDate, endDate }
  }
  return {
    allDay: false as const,
    startAt: input.startsAt,
    endAt: input.endsAt ?? input.startsAt + 1,
    timeZone: 'UTC',
  }
}

const PROJECTS_ATTENDEE_TO_WORK = {
  invited: 'NEEDS_ACTION',
  accepted: 'ACCEPTED',
  declined: 'DECLINED',
  tentative: 'TENTATIVE',
} as const

/** How many projects' events are read from Work at the same time. */
const PROJECT_READS_AT_ONCE = 5

/** Every event tied to one project's record, across Work's pages. */
async function listWorkEventsOfProject(
  organizationId: string,
  projectId: string
): Promise<ServiceResult<WorkEventResource[]>> {
  const events: WorkEventResource[] = []
  let startingAfter: string | undefined
  for (let page = 0; page < 20; page += 1) {
    const result = await workClient().events.list(
      organizationId,
      { limit: 100, ...(startingAfter ? { startingAfter } : {}) },
      eventRecord(projectId)
    )
    if (result.error)
      return { data: null, error: workErrorToProjects(result.error) }
    events.push(...result.data.data)
    if (!result.data.has_more) return { data: events, error: null }
    const last = result.data.data.at(-1)
    if (!last) break
    startingAfter = last.id
  }
  return { data: null, error: getError('projects/internal-error') }
}

/**
 * `readableProjectIds` is `null` when the caller may read every project.
 * Projects the caller may not read are never asked of Work.
 */
export async function listEvents(
  organizationId: string,
  query: ListEventsQuery,
  readableProjectIds: ReadonlySet<string> | null
): Promise<ServiceResult<SerializedEvent[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const links = (
    await repository.listEventLinks(resolved.tenant.id, query.projectId)
  ).filter(
    (link) => !readableProjectIds || readableProjectIds.has(link.projectId)
  )
  const linksByEventId = new Map(links.map((link) => [link.eventId, link]))
  const projectIds = [...new Set(links.map((link) => link.projectId))]
  const events: WorkEventResource[] = []
  for (
    let start = 0;
    start < projectIds.length;
    start += PROJECT_READS_AT_ONCE
  ) {
    const pages = await Promise.all(
      projectIds
        .slice(start, start + PROJECT_READS_AT_ONCE)
        .map((projectId) => listWorkEventsOfProject(organizationId, projectId))
    )
    for (const page of pages) {
      if (page.error) return { data: null, error: page.error }
      events.push(...page.data)
    }
  }

  const data: SerializedEvent[] = []
  for (const event of events) {
    if (event.status === 'CANCELLED') continue
    const link = linksByEventId.get(event.id)
    if (!link || !belongsToProjectEvent(event, link)) continue
    const serialized = await serializeProjectWorkEvent(
      organizationId,
      event,
      link
    )
    if (serialized.error) return serialized
    data.push(serialized.data)
  }
  data.sort((a, b) => a.startsAt - b.startsAt || a.id.localeCompare(b.id))
  return { data, error: null }
}

export async function createEvent(
  organizationId: string,
  body: CreateEventBody,
  personId: string | null
): Promise<ServiceResult<SerializedEvent>> {
  if (!personId) return { data: null, error: getError('projects/forbidden') }
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const project = await projects.resolveProject(
    resolved.tenant.id,
    body.projectId
  )
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const calendarId = await ensurePrimaryCalendarId(organizationId, personId)
  if (typeof calendarId !== 'string') return { data: null, error: calendarId }
  const created = await workClient().events.create(
    organizationId,
    {
      calendarId,
      title: body.title,
      description: body.description ?? null,
      location: body.location ?? null,
      meetingUrl: body.meetingUrl ?? null,
      createdBy: personId,
      ...workEventTiming(body),
    },
    eventRecord(project.id)
  )
  if (created.error)
    return { data: null, error: workErrorToProjects(created.error) }
  const now = toDbUnixSeconds(nowUnixSeconds())
  const link = await repository.createEventLink({
    eventId: created.data.id,
    tenantId: resolved.tenant.id,
    projectId: project.id,
    goalId: body.goalId ?? null,
    issueId: body.issueId ?? null,
    kind: body.kind ?? 'event',
    createdAt: now,
    updatedAt: now,
  })
  let rule: WorkRecurrenceRule | null = null
  if (body.recurrence) {
    const set = await workClient().events.recurrence.set(
      organizationId,
      created.data.id,
      toWorkRecurrenceDraft(body.recurrence),
      eventChange(project.id, personId)
    )
    if (set.error) return { data: null, error: workErrorToProjects(set.error) }
    rule = set.data
  }
  return { data: serializeWorkEvent(created.data, link, rule), error: null }
}

export async function retrieveEvent(
  organizationId: string,
  eventId: string
): Promise<ServiceResult<SerializedEvent>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const found = await findProjectWorkEvent(
    organizationId,
    resolved.tenant.id,
    eventId
  )
  if (found.error) return { data: null, error: found.error }
  return serializeProjectWorkEvent(organizationId, found.event, found.link)
}

export async function updateEvent(
  organizationId: string,
  eventId: string,
  body: UpdateEventBody,
  personId: string | null
): Promise<ServiceResult<SerializedEvent>> {
  if (!personId) return { data: null, error: getError('projects/forbidden') }
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const found = await findProjectWorkEvent(
    organizationId,
    resolved.tenant.id,
    eventId
  )
  if (found.error) return { data: null, error: found.error }
  const current = serializeWorkEvent(found.event, found.link, null)
  const eventPatch = {
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.description !== undefined
      ? { description: body.description }
      : {}),
    ...(body.location !== undefined ? { location: body.location } : {}),
    ...(body.meetingUrl !== undefined ? { meetingUrl: body.meetingUrl } : {}),
  }
  const timingTouched =
    body.startsAt !== undefined ||
    body.endsAt !== undefined ||
    body.allDay !== undefined
  if (timingTouched)
    Object.assign(
      eventPatch,
      workEventTiming({
        startsAt: body.startsAt ?? current.startsAt,
        endsAt: body.endsAt === undefined ? current.endsAt : body.endsAt,
        allDay: body.allDay ?? current.allDay,
      })
    )
  let updated = found.event
  if (Object.keys(eventPatch).length > 0) {
    const result = await workClient().events.update(
      organizationId,
      eventId,
      eventPatch,
      eventChange(found.link.projectId, personId)
    )
    if (result.error)
      return { data: null, error: workErrorToProjects(result.error) }
    updated = result.data
  }
  const linkPatch: UpdateEventLinkParams = {
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  }
  if (body.goalId !== undefined) linkPatch.goalId = body.goalId
  if (body.issueId !== undefined) linkPatch.issueId = body.issueId
  if (body.kind !== undefined) linkPatch.kind = body.kind
  const link = await repository.updateEventLink(
    resolved.tenant.id,
    eventId,
    linkPatch
  )
  let rule: WorkRecurrenceRule | null = null
  if (body.recurrence === null) {
    const cleared = await workClient().events.recurrence.clear(
      organizationId,
      eventId,
      eventChange(found.link.projectId, personId)
    )
    if (cleared.error)
      return { data: null, error: workErrorToProjects(cleared.error) }
    updated = cleared.data
  } else if (body.recurrence !== undefined) {
    const previous = await retrieveWorkEventRule(
      organizationId,
      eventId,
      found.link.projectId
    )
    if (previous.error) return { data: null, error: previous.error }
    const set = await workClient().events.recurrence.set(
      organizationId,
      eventId,
      toWorkRecurrenceDraft(body.recurrence, previous.rule),
      eventChange(found.link.projectId, personId)
    )
    if (set.error) return { data: null, error: workErrorToProjects(set.error) }
    rule = set.data
  } else {
    const currentRule = await retrieveWorkEventRule(
      organizationId,
      eventId,
      found.link.projectId
    )
    if (currentRule.error) return { data: null, error: currentRule.error }
    rule = currentRule.rule
  }
  return { data: serializeWorkEvent(updated, link, rule), error: null }
}

export async function removeEvent(
  organizationId: string,
  eventId: string,
  personId: string | null
): Promise<
  ServiceResult<{ object: 'projects.event'; id: string; deleted: true }>
> {
  if (!personId) return { data: null, error: getError('projects/forbidden') }
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const found = await findProjectWorkEvent(
    organizationId,
    resolved.tenant.id,
    eventId
  )
  if (found.error) return { data: null, error: found.error }
  const deleted = await workClient().events.delete(
    organizationId,
    eventId,
    personId,
    eventRecord(found.link.projectId)
  )
  if (deleted.error)
    return { data: null, error: workErrorToProjects(deleted.error) }
  await repository.deleteEventLink(resolved.tenant.id, eventId)
  return {
    data: { object: 'projects.event', id: eventId, deleted: true },
    error: null,
  }
}

export async function addAttendee(
  organizationId: string,
  eventId: string,
  body: AddAttendeeBody,
  personId: string | null
): Promise<ServiceResult<SerializedAttendee>> {
  if (!personId) return { data: null, error: getError('projects/forbidden') }
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const found = await findProjectWorkEvent(
    organizationId,
    resolved.tenant.id,
    eventId
  )
  if (found.error) return { data: null, error: found.error }
  const existing = found.event.participants.find(
    (participant) =>
      participant.kind === 'USER' && participant.participantId === body.userId
  )
  if (existing)
    return { data: null, error: getError('projects/attendee-exists') }
  const created = await workClient().eventParticipants.create(
    organizationId,
    eventId,
    {
      kind: 'USER',
      participantId: body.userId,
      status: PROJECTS_ATTENDEE_TO_WORK[body.response ?? 'invited'],
    },
    eventChange(found.link.projectId, personId)
  )
  if (created.error)
    return { data: null, error: workErrorToProjects(created.error) }
  const attendee = serializeWorkAttendee(created.data)
  if (!attendee)
    return { data: null, error: getError('projects/internal-error') }
  return { data: attendee, error: null }
}

export async function respondAttendee(
  organizationId: string,
  eventId: string,
  userId: string,
  body: RespondAttendeeBody,
  personId: string | null
): Promise<ServiceResult<SerializedAttendee>> {
  if (!personId) return { data: null, error: getError('projects/forbidden') }
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const found = await findProjectWorkEvent(
    organizationId,
    resolved.tenant.id,
    eventId
  )
  if (found.error) return { data: null, error: found.error }
  const existing = found.event.participants.find(
    (participant) =>
      participant.kind === 'USER' && participant.participantId === userId
  )
  if (!existing)
    return { data: null, error: getError('projects/attendee-not-found') }
  const updated = await workClient().eventParticipants.update(
    organizationId,
    eventId,
    existing.id,
    { status: PROJECTS_ATTENDEE_TO_WORK[body.response] },
    eventChange(found.link.projectId, personId)
  )
  if (updated.error)
    return { data: null, error: workErrorToProjects(updated.error) }
  const attendee = serializeWorkAttendee(updated.data)
  if (!attendee)
    return { data: null, error: getError('projects/internal-error') }
  return { data: attendee, error: null }
}

export async function removeAttendee(
  organizationId: string,
  eventId: string,
  userId: string,
  personId: string | null
): Promise<
  ServiceResult<{
    object: 'projects.event-attendee'
    id: string
    deleted: true
  }>
> {
  if (!personId) return { data: null, error: getError('projects/forbidden') }
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const found = await findProjectWorkEvent(
    organizationId,
    resolved.tenant.id,
    eventId
  )
  if (found.error) return { data: null, error: found.error }
  const existing = found.event.participants.find(
    (participant) =>
      participant.kind === 'USER' && participant.participantId === userId
  )
  if (!existing)
    return { data: null, error: getError('projects/attendee-not-found') }
  const deleted = await workClient().eventParticipants.delete(
    organizationId,
    eventId,
    existing.id,
    eventChange(found.link.projectId, personId)
  )
  if (deleted.error)
    return { data: null, error: workErrorToProjects(deleted.error) }
  return {
    data: { object: 'projects.event-attendee', id: existing.id, deleted: true },
    error: null,
  }
}

function checkReminderOwner(
  reminder: WorkReminder,
  userId: string
): ProjectsError | null {
  if (reminder.createdBy !== userId)
    return getError('projects/reminder-forbidden')
  return null
}

export async function listReminders(
  organizationId: string,
  createdBy: string
): Promise<ServiceResult<SerializedReminder[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const page = await listProjectReminders(organizationId, {
    userId: createdBy,
  })
  if (page.error) return { data: null, error: page.error }
  const data: SerializedReminder[] = []
  for (const reminder of page.reminders) {
    if (reminder.createdBy !== createdBy) continue
    const rule = await retrieveWorkRule(organizationId, reminder.id)
    if (rule.error) return { data: null, error: rule.error }
    data.push(serializeReminder(reminder, resolved.tenant.id, rule.rule))
  }
  return { data, error: null }
}

export async function createReminder(
  organizationId: string,
  body: CreateReminderBody
): Promise<ServiceResult<SerializedReminder>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const created = await workClient().reminders.create(organizationId, {
    context: workContextForTarget(body),
    title: reminderTitleForTarget(body),
    remindAt: body.remindAt ?? null,
    offsetMinutesBeforeDue: body.offsetMinutesBeforeDue ?? null,
    channel: body.channel ?? 'in-app',
    userId: body.createdBy,
    createdBy: body.createdBy,
  })
  if (created.error)
    return { data: null, error: workErrorToProjects(created.error) }
  let rule: WorkRecurrenceRule | null = null
  if (body.recurrence) {
    const set = await workClient().reminders.recurrence.set(
      organizationId,
      created.data.id,
      toWorkRecurrenceDraft(body.recurrence)
    )
    if (set.error) return { data: null, error: workErrorToProjects(set.error) }
    rule = set.data
  }
  return {
    data: serializeReminder(created.data, resolved.tenant.id, rule),
    error: null,
  }
}

export async function updateReminder(
  organizationId: string,
  reminderId: string,
  userId: string,
  body: UpdateReminderBody
): Promise<ServiceResult<SerializedReminder>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const existing = await workClient().reminders.retrieve(
    organizationId,
    reminderId
  )
  if (existing.error?.code === 'work/reminder-not-found')
    return { data: null, error: getError('projects/reminder-not-found') }
  if (existing.error)
    return { data: null, error: workErrorToProjects(existing.error) }
  if (existing.data.context?.service !== 'projects')
    return { data: null, error: getError('projects/reminder-not-found') }
  const forbidden = checkReminderOwner(existing.data, userId)
  if (forbidden) return { data: null, error: forbidden }
  // Work holds a single context triple while the old columns were
  // independent. A target patch therefore replaces the target outright:
  // merging would leave a shadowed second id behind the issue-first
  // precedence below.
  const targetsTouched =
    body.issueId !== undefined ||
    body.goalId !== undefined ||
    body.eventId !== undefined
  let updated = existing.data
  const patch = {
    ...(targetsTouched
      ? {
          context:
            workContextForTarget({
              issueId: body.issueId ?? null,
              goalId: body.goalId ?? null,
              eventId: body.eventId ?? null,
            }) ?? null,
        }
      : {}),
    ...(body.remindAt !== undefined ? { remindAt: body.remindAt } : {}),
    ...(body.offsetMinutesBeforeDue !== undefined
      ? { offsetMinutesBeforeDue: body.offsetMinutesBeforeDue }
      : {}),
    ...(body.active !== undefined
      ? {
          status: body.active ? ('SCHEDULED' as const) : ('CANCELLED' as const),
        }
      : {}),
  }
  if (Object.keys(patch).length > 0) {
    const result = await workClient().reminders.update(
      organizationId,
      reminderId,
      patch
    )
    if (result.error?.code === 'work/reminder-not-found')
      return { data: null, error: getError('projects/reminder-not-found') }
    if (result.error)
      return { data: null, error: workErrorToProjects(result.error) }
    updated = result.data
  }
  let rule: WorkRecurrenceRule | null = null
  if (body.recurrence !== undefined) {
    if (body.recurrence === null) {
      const cleared = await workClient().reminders.recurrence.clear(
        organizationId,
        reminderId
      )
      if (cleared.error?.code === 'work/reminder-not-found')
        return { data: null, error: getError('projects/reminder-not-found') }
      if (cleared.error)
        return { data: null, error: workErrorToProjects(cleared.error) }
      updated = cleared.data
    } else {
      const currentRule = await retrieveWorkRule(organizationId, reminderId)
      if (currentRule.error) return { data: null, error: currentRule.error }
      const set = await workClient().reminders.recurrence.set(
        organizationId,
        reminderId,
        toWorkRecurrenceDraft(body.recurrence, currentRule.rule)
      )
      if (set.error?.code === 'work/reminder-not-found')
        return { data: null, error: getError('projects/reminder-not-found') }
      if (set.error)
        return { data: null, error: workErrorToProjects(set.error) }
      rule = set.data
    }
  } else {
    const currentRule = await retrieveWorkRule(organizationId, reminderId)
    if (currentRule.error) return { data: null, error: currentRule.error }
    rule = currentRule.rule
  }
  return {
    data: serializeReminder(updated, resolved.tenant.id, rule),
    error: null,
  }
}

export async function removeReminder(
  organizationId: string,
  reminderId: string,
  userId: string
): Promise<
  ServiceResult<{ object: 'projects.reminder'; id: string; deleted: true }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const existing = await workClient().reminders.retrieve(
    organizationId,
    reminderId
  )
  if (existing.error?.code === 'work/reminder-not-found')
    return { data: null, error: getError('projects/reminder-not-found') }
  if (existing.error)
    return { data: null, error: workErrorToProjects(existing.error) }
  if (existing.data.context?.service !== 'projects')
    return { data: null, error: getError('projects/reminder-not-found') }
  const forbidden = checkReminderOwner(existing.data, userId)
  if (forbidden) return { data: null, error: forbidden }
  const result = await workClient().reminders.delete(
    organizationId,
    reminderId,
    userId
  )
  if (result.error?.code === 'work/reminder-not-found')
    return { data: null, error: getError('projects/reminder-not-found') }
  if (result.error)
    return { data: null, error: workErrorToProjects(result.error) }
  return {
    data: { object: 'projects.reminder', id: reminderId, deleted: true },
    error: null,
  }
}

async function resolveWorkReminderTargetDueAt(
  organizationId: string,
  tenantId: string,
  reminder: WorkReminder
): Promise<{ dueAt: number | null; error: ProjectsError | null }> {
  const target = workReminderTarget(reminder)
  if (target.issueId) {
    const due = await repository.retrieveIssueDueDate(tenantId, target.issueId)
    return {
      dueAt: nullableFromDbUnixSeconds(due?.dueDate ?? null),
      error: null,
    }
  }
  if (target.goalId) {
    const due = await repository.retrieveGoalTargetDate(tenantId, target.goalId)
    return {
      dueAt: nullableFromDbUnixSeconds(due?.targetDate ?? null),
      error: null,
    }
  }
  if (target.eventId) {
    const link = await repository.retrieveEventLink(tenantId, target.eventId)
    if (!link) return { dueAt: null, error: null }
    const result = await workClient().events.retrieve(
      organizationId,
      link.eventId,
      eventRecord(link.projectId)
    )
    if (result.error)
      return { dueAt: null, error: workErrorToProjects(result.error) }
    if (!belongsToProjectEvent(result.data, link))
      return { dueAt: null, error: null }
    const event = result.data
    if (event.allDay)
      return {
        dueAt: event.startDate
          ? unixSecondsFromDateOnly(event.startDate)
          : null,
        error: null,
      }
    return { dueAt: event.startAt, error: null }
  }
  return { dueAt: null, error: null }
}

async function effectiveWorkReminderBase(
  organizationId: string,
  tenantId: string,
  reminder: WorkReminder
): Promise<{ base: number | null; error: ProjectsError | null }> {
  if (reminder.remindAt !== null)
    return { base: reminder.remindAt, error: null }
  if (reminder.offsetMinutesBeforeDue === null)
    return { base: null, error: null }
  const target = await resolveWorkReminderTargetDueAt(
    organizationId,
    tenantId,
    reminder
  )
  if (target.error) return { base: null, error: target.error }
  if (target.dueAt === null) return { base: null, error: null }
  return {
    base: target.dueAt - reminder.offsetMinutesBeforeDue * 60,
    error: null,
  }
}

export async function listDueReminders(
  organizationId: string,
  at: number | null,
  createdBy?: string
): Promise<ServiceResult<SerializedDueReminder[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const moment = at ?? nowUnixSeconds()
  const page = await listProjectReminders(organizationId, {
    status: 'SCHEDULED',
    ...(createdBy ? { userId: createdBy } : {}),
  })
  if (page.error) return { data: null, error: page.error }
  const scoped =
    createdBy === undefined
      ? page.reminders
      : page.reminders.filter((reminder) => reminder.createdBy === createdBy)
  const due: SerializedDueReminder[] = []
  for (const reminder of scoped) {
    const baseResult = await effectiveWorkReminderBase(
      organizationId,
      resolved.tenant.id,
      reminder
    )
    if (baseResult.error) return { data: null, error: baseResult.error }
    if (baseResult.base === null) continue
    const base = baseResult.base
    const rule = await retrieveWorkRule(organizationId, reminder.id)
    if (rule.error) return { data: null, error: rule.error }
    if (!rule.rule) {
      if (base <= moment)
        due.push(serializeDueReminder(reminder, resolved.tenant.id, null, base))
      continue
    }
    const occurrences = expandOccurrences(
      workRuleToRecurrenceRule(rule.rule, base),
      base,
      moment
    )
    if (occurrences.length === 0) continue
    due.push(
      serializeDueReminder(
        reminder,
        resolved.tenant.id,
        rule.rule,
        occurrences[occurrences.length - 1].start
      )
    )
  }
  due.sort((a, b) => a.dueAt - b.dueAt || (a.id < b.id ? -1 : 1))
  // Computing dues never writes: there is no scheduler in this goal, so no
  // reminder is marked sent, snoozed, or otherwise mutated here.
  return { data: due, error: null }
}

function eventOccurrenceId(eventId: string, start: number): string {
  return `${eventId}-${start}`
}

function eventEntriesForEvent(
  event: SerializedEvent,
  windowStart: number,
  windowEnd: number
): SerializedCalendarEntry[] {
  const kind = (
    event.kind === 'meeting' ? 'meeting' : 'event'
  ) as CalendarEntryKind
  const startsAt = event.startsAt
  const endsAt = event.endsAt
  const rule = eventRecurrenceRule(event)
  if (!rule) {
    const effectiveEnd = endsAt ?? startsAt
    if (startsAt > windowEnd || effectiveEnd < windowStart) return []
    return [
      {
        object: 'calendar-entry',
        kind,
        id: event.id,
        occurrenceStart: startsAt,
        occurrenceEnd: endsAt,
        allDay: event.allDay,
        title: event.title,
        projectId: event.projectId,
      },
    ]
  }
  return expandOccurrences(rule, windowStart, windowEnd).map((occurrence) => ({
    object: 'calendar-entry' as const,
    kind,
    id: eventOccurrenceId(event.id, occurrence.start),
    occurrenceStart: occurrence.start,
    occurrenceEnd: occurrence.end,
    allDay: event.allDay,
    title: event.title,
    projectId: event.projectId,
  }))
}

function issueEntriesForRow(
  row: CalendarIssueRow,
  windowStart: number,
  windowEnd: number
): SerializedCalendarEntry[] {
  if (row.status === 'done' || row.status === 'canceled') return []
  const entries: SerializedCalendarEntry[] = []
  const dueDate = nullableFromDbUnixSeconds(row.dueDate)
  if (dueDate !== null && dueDate >= windowStart && dueDate <= windowEnd) {
    entries.push({
      object: 'calendar-entry',
      kind: 'work-item',
      id: `${row.id}-due`,
      occurrenceStart: dueDate,
      occurrenceEnd: dueDate,
      allDay: true,
      title: row.title,
      projectId: row.projectId,
      issueIdentifier: row.identifier,
    })
  }
  const plannedStart = nullableFromDbUnixSeconds(row.plannedStartDate)
  const plannedFinish = nullableFromDbUnixSeconds(row.plannedFinishDate)
  if (plannedStart !== null || plannedFinish !== null) {
    const start = plannedStart ?? (plannedFinish as number)
    const end = plannedFinish ?? (plannedStart as number)
    if (start <= windowEnd && end >= windowStart) {
      entries.push({
        object: 'calendar-entry',
        kind: 'work-item',
        id: `${row.id}-planned`,
        occurrenceStart: start,
        occurrenceEnd: end,
        allDay: false,
        title: row.title,
        projectId: row.projectId,
        issueIdentifier: row.identifier,
      })
    }
  }
  return entries
}

const CALENDAR_KIND_MODULES: Record<CalendarEntryKind, string> = {
  project: 'projects',
  goal: 'goals',
  'work-item': 'issues',
  event: 'calendar',
  meeting: 'calendar',
}

export async function getCalendar(
  organizationId: string,
  query: CalendarQuery,
  modules: readonly string[],
  readableProjectIds: ReadonlySet<string> | null
): Promise<ServiceResult<SerializedCalendar>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const tenantId = resolved.tenant.id
  if (query.projectId) {
    const project = await projects.resolveProject(tenantId, query.projectId)
    if (!project)
      return { data: null, error: getError('projects/project-not-found') }
  }
  const wanted = (kind: CalendarEntryKind): boolean =>
    (query.kinds === null || query.kinds.includes(kind)) &&
    modules.includes(CALENDAR_KIND_MODULES[kind])
  const entries: SerializedCalendarEntry[] = []
  const { from, to } = query

  if (wanted('project')) {
    const rows = await repository.listCalendarProjects(
      tenantId,
      query.projectId
    )
    for (const row of rows) {
      const start = nullableFromDbUnixSeconds(row.startDate)
      const end = nullableFromDbUnixSeconds(row.targetDate)
      if (start === null && end === null) continue
      const occurrenceStart = start ?? (end as number)
      const occurrenceEnd = end ?? (start as number)
      if (occurrenceStart > to || occurrenceEnd < from) continue
      entries.push({
        object: 'calendar-entry',
        kind: 'project',
        id: row.id,
        occurrenceStart,
        occurrenceEnd,
        allDay: true,
        title: row.name,
        projectId: row.id,
      })
    }
  }

  if (wanted('goal')) {
    const rows = await repository.listCalendarGoals(tenantId, query.projectId)
    for (const row of rows) {
      const start = nullableFromDbUnixSeconds(row.startDate)
      const end = nullableFromDbUnixSeconds(row.targetDate)
      if (start === null && end === null) continue
      const occurrenceStart = start ?? (end as number)
      const occurrenceEnd = end ?? (start as number)
      if (occurrenceStart > to || occurrenceEnd < from) continue
      entries.push({
        object: 'calendar-entry',
        kind: 'goal',
        id: row.id,
        occurrenceStart,
        occurrenceEnd,
        allDay: true,
        title: row.name,
        projectId: row.projectId,
      })
    }
  }

  if (wanted('work-item')) {
    const rows = await repository.listCalendarIssues(tenantId, query.projectId)
    for (const row of rows) {
      entries.push(...issueEntriesForRow(row, from, to))
    }
  }

  if (wanted('event') || wanted('meeting')) {
    const events = await listEvents(
      organizationId,
      { ...(query.projectId ? { projectId: query.projectId } : {}) },
      readableProjectIds
    )
    if (events.error) return { data: null, error: events.error }
    for (const event of events.data) {
      if (event.kind === 'meeting' && !wanted('meeting')) continue
      if (event.kind !== 'meeting' && !wanted('event')) continue
      entries.push(...eventEntriesForEvent(event, from, to))
    }
  }

  entries.sort(
    (a, b) => a.occurrenceStart - b.occurrenceStart || (a.id < b.id ? -1 : 1)
  )
  return { data: { object: 'calendar', entries }, error: null }
}

type OpenWorkflowState = {
  name: string
  category: SerializedMyWorkIssue['statusCategory']
}

const OPEN_WORKFLOW_CATEGORIES = ['backlog', 'unstarted', 'started'] as const

function isOpenCategory(
  category: string
): category is SerializedMyWorkIssue['statusCategory'] {
  return (OPEN_WORKFLOW_CATEGORIES as readonly string[]).includes(category)
}

function toMyWorkIssue(
  row: repository.MyWorkIssueRow,
  states: ReadonlyMap<string, OpenWorkflowState>
): SerializedMyWorkIssue | null {
  const state = states.get(row.workflowStateId)
  // A row whose state is not open was reclassified after the query; skip it.
  if (!state) return null
  return {
    object: 'projects.my-work-issue',
    id: row.id,
    projectId: row.projectId,
    projectKey: row.projectKey,
    identifier: row.identifier,
    title: row.title,
    status: state.name,
    statusCategory: state.category,
    priority: row.priority,
    dueDate: nullableFromDbUnixSeconds(row.dueDate),
    plannedStartDate: nullableFromDbUnixSeconds(row.plannedStartDate),
    plannedFinishDate: nullableFromDbUnixSeconds(row.plannedFinishDate),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

function toMyWorkSection<Row extends repository.MyWorkIssueRow, Item>(
  section: repository.MyWorkSectionRows<Row>,
  states: ReadonlyMap<string, OpenWorkflowState>,
  build: (row: Row, issue: SerializedMyWorkIssue) => Item
): SerializedMyWorkSection<Item> {
  const items = section.rows.flatMap((row) => {
    const issue = toMyWorkIssue(row, states)
    return issue ? [build(row, issue)] : []
  })
  return {
    items,
    totalCount: section.totalCount,
    hasMore: section.totalCount > items.length,
  }
}

const emptyMyWorkSection = <T>(): SerializedMyWorkSection<T> => ({
  items: [],
  totalCount: 0,
  hasMore: false,
})

export type MyWorkAccess = repository.MyWorkAccess

export async function getMyWork(
  organizationId: string,
  userId: string,
  modules: readonly string[],
  now?: number,
  access: MyWorkAccess = {
    readableProjectIds: null,
    allowUnassignedWorkspace: true,
  },
  options: { timeZone?: string } = {}
): Promise<ServiceResult<SerializedMyWork>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const tenantId = resolved.tenant.id
  const moment = now ?? nowUnixSeconds()
  const issuesEnabled = modules.includes('issues')
  const calendarEnabled = modules.includes('calendar')
  const goalsEnabled = modules.includes('goals')
  const sectionErrors: SerializedMyWork['sectionErrors'] = {}
  const timeZone = safeTimeZone(options.timeZone)
  const startOfToday = startOfLocalDay(moment, timeZone)
  const endOfTomorrow = startOfLocalDay(moment, timeZone, 2)

  let inProgress = emptyMyWorkSection<SerializedMyWorkIssue>()
  let delegated =
    emptyMyWorkSection<SerializedMyWork['delegated']['items'][number]>()
  let due = emptyMyWorkSection<SerializedMyWork['due']['items'][number]>()
  let completedToday =
    emptyMyWorkSection<SerializedMyWork['completedToday']['items'][number]>()
  let assigned = emptyMyWorkSection<SerializedMyWorkIssue>()
  let teamIssues = emptyMyWorkSection<SerializedMyWorkIssue>()
  let assignedGoals: SerializedMyWork['assignedGoals'] =
    emptyMyWorkSection<
      NonNullable<SerializedMyWork['assignedGoals']>['items'][number]
    >()
  let created = emptyMyWorkSection<SerializedMyWorkIssue>()
  let agentWork = emptyMyWorkSection<SerializedMyWorkAgentIssue>()

  if (issuesEnabled) {
    // Open means workflow category backlog, unstarted or started: states may
    // be renamed, so never compare `status` strings.
    const workflow = await listVisibleWorkflowStates(organizationId).catch(
      () => ({ data: null, error: getError('projects/internal-error') })
    )
    if (workflow.error) {
      const error = toClientError(workflow.error)
      sectionErrors.assigned = error
      sectionErrors.created = error
      sectionErrors.agentWork = error
      sectionErrors.teamIssues = error
      sectionErrors.inProgress = error
      sectionErrors.delegated = error
      sectionErrors.due = error
      sectionErrors.completedToday = error
      sectionErrors.needsYou = error
    } else {
      const openStates = new Map<string, OpenWorkflowState>()
      for (const state of workflow.data)
        if (isOpenCategory(state.category))
          openStates.set(state.id, {
            name: state.name,
            category: state.category,
          })
      const openStateIds = [...openStates.keys()]
      const startedStateIds = [...openStates]
        .filter(([, state]) => state.category === 'started')
        .map(([id]) => id)
      // Live View, the fleet board and My Work all read presence from this one call.
      const activeExecutions = listActiveAgentSessions({
        tenantId,
        createdByUserId: userId,
        now: moment,
      })
      const [
        assignedResult,
        createdResult,
        agentResult,
        teamIssuesResult,
        inProgressResult,
        dueResult,
        delegatedResult,
        completedResult,
      ] = await Promise.allSettled([
        repository.listAssignedMyWorkIssues(
          tenantId,
          userId,
          openStateIds,
          access
        ),
        repository.listCreatedMyWorkIssues(
          tenantId,
          userId,
          openStateIds,
          access
        ),
        activeExecutions.then((executions) =>
          repository.listAgentWorkMyWorkIssues(
            tenantId,
            openStateIds,
            access,
            executions
          )
        ),
        access.memberTeamIds?.length
          ? repository.listTeamMyWorkIssues(
              tenantId,
              userId,
              openStateIds,
              access
            )
          : Promise.resolve({ rows: [], totalCount: 0 }),
        repository.listInProgressMyWorkIssues(
          tenantId,
          userId,
          startedStateIds,
          access
        ),
        repository.listDueMyWorkIssues(
          tenantId,
          userId,
          openStateIds,
          access,
          moment + 7 * 24 * 60 * 60
        ),
        Promise.all([
          repository.listDelegatedMyWorkRuns(tenantId, userId, access, moment),
          activeExecutions,
        ]).then(async ([runs, executions]) => ({
          runs,
          activeExecutionIds: new Set(
            executions.map((execution) => execution.id)
          ),
          agentClosed: await repository.listAgentClosedIssueIds(
            tenantId,
            runs
              .filter((run) => run.runStatus === 'completed')
              .map((run) => run.issue.id)
          ),
        })),
        repository.listCompletedMyWorkIssues(
          tenantId,
          userId,
          access,
          startOfToday,
          moment
        ),
      ])
      const failure = {
        code: 'projects/internal-error',
        message: 'Something went wrong. Please try again.',
      }
      if (assignedResult.status === 'fulfilled')
        assigned = toMyWorkSection(
          assignedResult.value,
          openStates,
          (_row, issue) => issue
        )
      else sectionErrors.assigned = failure
      if (createdResult.status === 'fulfilled')
        created = toMyWorkSection(
          createdResult.value,
          openStates,
          (_row, issue) => issue
        )
      else sectionErrors.created = failure
      if (agentResult.status === 'fulfilled')
        agentWork = toMyWorkSection(
          agentResult.value,
          openStates,
          (row, issue) => ({
            ...issue,
            execution: {
              id: row.execution.id,
              status: row.execution.status,
              startedAt: nullableFromDbUnixSeconds(row.execution.startedAt),
            },
          })
        )
      else sectionErrors.agentWork = failure
      if (teamIssuesResult.status === 'fulfilled')
        teamIssues = toMyWorkSection(
          teamIssuesResult.value,
          openStates,
          (_row, issue) => issue
        )
      else sectionErrors.teamIssues = failure

      if (inProgressResult.status === 'fulfilled')
        inProgress = toMyWorkSection(
          inProgressResult.value,
          openStates,
          (_row, issue) => issue
        )
      else sectionErrors.inProgress = failure

      if (dueResult.status === 'fulfilled') {
        const items = toMyWorkSection(
          dueResult.value,
          openStates,
          (_row, issue) => ({
            ...issue,
            dueBucket:
              (issue.dueDate ?? 0) < moment
                ? ('overdue' as const)
                : ('soon' as const),
          })
        )
        items.items.sort(
          (a, b) =>
            Number(a.dueBucket === 'soon') - Number(b.dueBucket === 'soon') ||
            (a.dueDate ?? 0) - (b.dueDate ?? 0) ||
            (a.id < b.id ? -1 : 1)
        )
        due = items
      } else sectionErrors.due = failure

      if (delegatedResult.status === 'fulfilled') {
        const { runs, activeExecutionIds, agentClosed } = delegatedResult.value
        const seen = new Set<string>()
        const items: SerializedMyWork['delegated']['items'] = []
        // Runs arrive newest first, so the first Run seen for an Issue is its latest.
        for (const run of runs) {
          if (seen.has(run.issue.id)) continue
          const agentState = resolveAgentWorkState({
            runStatus: run.runStatus,
            runCompletedAt: nullableFromDbUnixSeconds(run.runCompletedAt),
            latestExecution: run.latestExecution,
            activeExecutionIds,
            hasOpenDecision: run.hasOpenDecision,
            issueClosedByAgent: agentClosed.has(run.issue.id),
            now: moment,
          })
          if (!agentState) continue
          seen.add(run.issue.id)
          items.push({
            ...toTodayIssue(run.issue),
            runId: run.runId,
            agentState,
            execution: run.latestExecution
              ? {
                  id: run.latestExecution.id,
                  status: run.latestExecution.status,
                  startedAt: nullableFromDbUnixSeconds(
                    run.latestExecution.startedAt
                  ),
                }
              : null,
          })
        }
        items.sort(
          (a, b) =>
            compareAgentStates(a.agentState, b.agentState) ||
            b.updatedAt - a.updatedAt ||
            (a.id < b.id ? -1 : 1)
        )
        delegated = {
          items: items.slice(0, repository.MY_WORK_SECTION_LIMIT),
          totalCount: items.length,
          hasMore: items.length > repository.MY_WORK_SECTION_LIMIT,
        }
      } else sectionErrors.delegated = failure

      if (completedResult.status === 'fulfilled')
        completedToday = {
          items: completedResult.value.rows.map((row) => ({
            ...toTodayIssue(row.issue),
            completedAt: fromDbUnixSeconds(row.completedAt),
            completedBy: row.completedBy,
          })),
          totalCount: completedResult.value.totalCount,
          hasMore:
            completedResult.value.totalCount >
            completedResult.value.rows.length,
        }
      else sectionErrors.completedToday = failure
    }
  }

  if (goalsEnabled) {
    try {
      const result = await repository.listMyWorkGoals(tenantId, userId, access)
      assignedGoals = {
        items: result.rows.map((row) => {
          const personal = row.ownerUserId === userId
          const team =
            row.teamId !== null && access.memberTeamIds?.includes(row.teamId)
          return {
            id: row.id,
            projectId: row.projectId,
            name: row.name,
            targetDate: nullableFromDbUnixSeconds(row.targetDate),
            assignment:
              personal && team ? 'both' : personal ? 'personal' : 'team',
          }
        }),
        totalCount: result.totalCount,
        hasMore: result.totalCount > result.rows.length,
      }
    } catch {
      sectionErrors.assignedGoals = {
        code: 'projects/internal-error',
        message: 'Assigned goals could not be loaded.',
      }
    }
  }

  const upcomingEvents: SerializedMyWork['upcomingEvents'] = []
  if (calendarEnabled) {
    const events = await listEvents(
      organizationId,
      {},
      access.readableProjectIds ? new Set(access.readableProjectIds) : null
    )
    if (events.error) {
      sectionErrors.upcomingEvents = toClientError(events.error)
    } else
      for (const event of events.data) {
        const attendee = event.attendees.find(
          (attendee) => attendee.userId === userId
        )
        if (attendee?.response === 'declined') continue
        if (!attendee && event.createdBy !== userId) continue

        const rule = eventRecurrenceRule(event)
        if (rule) {
          const occurrence = nextOccurrence(rule, moment)
          if (occurrence)
            upcomingEvents.push({
              ...event,
              startsAt: occurrence.start,
              endsAt: occurrence.end,
            })
        } else if ((event.endsAt ?? event.startsAt) >= moment) {
          upcomingEvents.push(event)
        }
      }
    upcomingEvents.sort((a, b) => a.startsAt - b.startsAt)
  }

  let dueReminders: SerializedDueReminder[] = []
  let agendaReminders: SerializedDueReminder[] = []
  if (calendarEnabled) {
    const [due, agendaDue] = await Promise.all([
      listDueReminders(organizationId, moment, userId),
      listDueReminders(organizationId, endOfTomorrow, userId),
    ])
    if (due.error) sectionErrors.dueReminders = toClientError(due.error)
    else dueReminders = due.data
    if (agendaDue.error) sectionErrors.agenda = toClientError(agendaDue.error)
    else agendaReminders = agendaDue.data
  }
  if (calendarEnabled && sectionErrors.upcomingEvents && !sectionErrors.agenda)
    sectionErrors.agenda = sectionErrors.upcomingEvents
  const agendaItems = sectionErrors.agenda
    ? []
    : buildAgenda(upcomingEvents, agendaReminders, startOfToday, endOfTomorrow)
  const agenda = {
    items: agendaItems.slice(0, repository.MY_WORK_SECTION_LIMIT),
    totalCount: agendaItems.length,
    hasMore: agendaItems.length > repository.MY_WORK_SECTION_LIMIT,
  }

  // Count only: the Inbox view lists the Decisions and approvals that wait on me.
  const needsYouCount = delegated.items.filter(
    (item) =>
      item.agentState === 'needs-approval' || item.agentState === 'needs-input'
  ).length

  const sectionStates = emptySectionStates()
  const stateOf = (
    key: keyof SerializedMyWork['sectionErrors'],
    configured: boolean,
    count: number
  ) =>
    sectionStateFor({
      configured,
      failed: sectionErrors[key] !== undefined,
      count,
    })
  sectionStates.assigned = stateOf(
    'assigned',
    issuesEnabled,
    assigned.items.length
  )
  sectionStates.teamIssues = stateOf(
    'teamIssues',
    issuesEnabled,
    teamIssues.items.length
  )
  sectionStates.created = stateOf(
    'created',
    issuesEnabled,
    created.items.length
  )
  sectionStates.agentWork = stateOf(
    'agentWork',
    issuesEnabled,
    agentWork.items.length
  )
  sectionStates.inProgress = stateOf(
    'inProgress',
    issuesEnabled,
    inProgress.items.length
  )
  sectionStates.delegated = stateOf(
    'delegated',
    issuesEnabled,
    delegated.items.length
  )
  sectionStates.due = stateOf('due', issuesEnabled, due.items.length)
  sectionStates.completedToday = stateOf(
    'completedToday',
    issuesEnabled,
    completedToday.items.length
  )
  sectionStates.needsYou = stateOf('needsYou', issuesEnabled, needsYouCount)
  sectionStates.assignedGoals = stateOf(
    'assignedGoals',
    goalsEnabled,
    assignedGoals?.items.length ?? 0
  )
  sectionStates.upcomingEvents = stateOf(
    'upcomingEvents',
    calendarEnabled,
    upcomingEvents.length
  )
  sectionStates.dueReminders = stateOf(
    'dueReminders',
    calendarEnabled,
    dueReminders.length
  )
  sectionStates.agenda = stateOf('agenda', calendarEnabled, agenda.items.length)

  return {
    data: {
      object: 'my-work',
      userId,
      scope: 'user',
      assigned,
      teamIssues,
      assignedGoals,
      created,
      agentWork,
      upcomingEvents,
      dueReminders,
      needsYou: { count: needsYouCount },
      inProgress,
      delegated,
      due,
      agenda,
      completedToday,
      sectionStates,
      modules: {
        issues: issuesEnabled,
        calendar: calendarEnabled,
        goals: goalsEnabled,
      },
      sectionErrors,
    },
    error: null,
  }
}
