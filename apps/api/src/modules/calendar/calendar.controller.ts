import type { Request, Response } from 'express'

import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { requestModules } from '../../http/module-access.js'
import { listMyWorkTeamScope } from '../teams/index.js'
import {
  getSessionPrincipal,
  getSessionUserId,
} from '../../http/session-auth.js'
import {
  actorFromRequest,
  canReadSharedScope,
  effectiveTeamPrincipal,
  isEffectiveAdmin,
  getRequestProjectAccessScope,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import * as service from './calendar.service.js'
import * as preferences from '../preferences/preferences.service.js'
import {
  CALENDAR_PREFERENCES_KEY,
  calendarPreferencesSchema,
} from '@876/projects/preferences'
import {
  addAttendeeBodySchema,
  attendeeParamsSchema,
  createEventBodySchema,
  createReminderBodySchema,
  dueRemindersQuerySchema,
  eventParamsSchema,
  listEventsQuerySchema,
  listRemindersQuerySchema,
  myWorkQuerySchema,
  organizationParamsSchema,
  parseCalendarQuery,
  parseDueRemindersQuery,
  reminderMutationQuerySchema,
  reminderParamsSchema,
  respondAttendeeBodySchema,
  updateEventBodySchema,
  updateReminderBodySchema,
} from './calendar.schemas.js'

export async function listEvents(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listEventsQuerySchema.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted && query.projectId) {
    try {
      const actor = await resolveProjectActor(req, res)
      const checked = await resolveProjectScope(
        params.organizationId,
        query.projectId,
        actor,
        'read'
      )
      if (checked.error)
        return sendProjectsResult(res, { data: null, error: checked.error })
    } catch (error) {
      if (sendAccessFailure(res, error)) return
      throw error
    }
  }
  const result = await service.listEvents(
    params.organizationId,
    query,
    scope && !scope.unrestricted ? scope.readableIds : null
  )
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/events`
  )
}

export async function createEvent(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createEventBodySchema.parse(req.body)
  try {
    const actor = await resolveProjectActor(req, res)
    const checked = await resolveProjectScope(
      params.organizationId,
      body.projectId,
      actor,
      'write'
    )
    if (checked.error)
      return sendProjectsResult(res, { data: null, error: checked.error })
  } catch (error) {
    if (sendAccessFailure(res, error)) return
    throw error
  }
  return sendProjectsResult(
    res,
    await service.createEvent(
      params.organizationId,
      body,
      getSessionUserId(res)
    ),
    201
  )
}

export async function retrieveEvent(req: Request, res: Response) {
  const params = eventParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveEvent(params.organizationId, params.eventId)
  )
}

export async function updateEvent(req: Request, res: Response) {
  const params = eventParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateEvent(
      params.organizationId,
      params.eventId,
      updateEventBodySchema.parse(req.body),
      getSessionUserId(res)
    )
  )
}

export async function removeEvent(req: Request, res: Response) {
  const params = eventParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.removeEvent(
      params.organizationId,
      params.eventId,
      getSessionUserId(res)
    )
  )
}

export async function addAttendee(req: Request, res: Response) {
  const params = eventParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.addAttendee(
      params.organizationId,
      params.eventId,
      addAttendeeBodySchema.parse(req.body),
      getSessionUserId(res)
    ),
    201
  )
}

export async function respondAttendee(req: Request, res: Response) {
  const params = attendeeParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.respondAttendee(
      params.organizationId,
      params.eventId,
      params.userId,
      respondAttendeeBodySchema.parse(req.body),
      getSessionUserId(res)
    )
  )
}

export async function removeAttendee(req: Request, res: Response) {
  const params = attendeeParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.removeAttendee(
      params.organizationId,
      params.eventId,
      params.userId,
      getSessionUserId(res)
    )
  )
}

export async function listReminders(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listRemindersQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await service.listReminders(params.organizationId, query.createdBy),
    `/v1/organizations/${params.organizationId}/reminders`
  )
}

export async function createReminder(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createReminder(
      params.organizationId,
      createReminderBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateReminder(req: Request, res: Response) {
  const params = reminderParamsSchema.parse(req.params)
  const query = reminderMutationQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await service.updateReminder(
      params.organizationId,
      params.reminderId,
      query.userId,
      updateReminderBodySchema.parse(req.body)
    )
  )
}

export async function removeReminder(req: Request, res: Response) {
  const params = reminderParamsSchema.parse(req.params)
  const query = reminderMutationQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await service.removeReminder(
      params.organizationId,
      params.reminderId,
      query.userId
    )
  )
}

export async function listDueReminders(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const raw = dueRemindersQuerySchema.parse(req.query)
  const query = parseDueRemindersQuery(raw)
  return sendProjectsList(
    res,
    await service.listDueReminders(
      params.organizationId,
      query.at,
      query.createdBy
    ),
    `/v1/organizations/${params.organizationId}/reminders/due`
  )
}

export async function getCalendar(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = parseCalendarQuery({
    from: req.query.from,
    to: req.query.to,
    projectId: req.query.projectId,
    kinds: req.query.kinds,
  })
  const modules = await requestModules(req)
  if (!modules) return sendProjectsError(res, 'projects/identity-unavailable')
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted && query.projectId) {
    try {
      const actor = await resolveProjectActor(req, res)
      const checked = await resolveProjectScope(
        params.organizationId,
        query.projectId,
        actor,
        'read'
      )
      if (checked.error)
        return sendProjectsResult(res, { data: null, error: checked.error })
    } catch (error) {
      if (sendAccessFailure(res, error)) return
      throw error
    }
  }
  const result = await service.getCalendar(
    params.organizationId,
    query,
    modules,
    scope && !scope.unrestricted ? scope.readableIds : null
  )
  if (result.error === null && scope && !scope.unrestricted) {
    result.data = {
      ...result.data,
      entries: result.data.entries.filter(
        (entry) => !entry.projectId || scope.readableIds.has(entry.projectId)
      ),
    }
  }
  return sendProjectsResult(res, result)
}

/** The person's own time zone preference; UTC when unset or unreadable. */
async function personalTimeZone(
  organizationId: string,
  userId: string
): Promise<string | undefined> {
  try {
    const resolved = await preferences.retrieve(
      organizationId,
      CALENDAR_PREFERENCES_KEY,
      { userId },
      preferences.serviceActor
    )
    if (!('value' in resolved)) return undefined
    const parsed = calendarPreferencesSchema.safeParse(resolved.value)
    return parsed.success ? parsed.data.timeZone : undefined
  } catch {
    return undefined
  }
}

export async function getMyWork(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = myWorkQuerySchema.parse(req.query)
  const sessionUserId = getSessionUserId(res)
  if (sessionUserId && query.userId !== sessionUserId)
    return sendProjectsError(res, 'projects/forbidden')
  // Seam for Team Work: a `subject` other than the caller is refused for now.
  if (
    query.subject !== undefined &&
    query.subject !== (sessionUserId ?? query.userId)
  )
    return sendProjectsError(res, 'projects/forbidden')
  // The session tier already resolved effective modules; internal callers
  // resolve them once per request through the memoized module reader.
  const modules =
    getSessionPrincipal(res)?.modules ?? (await requestModules(req))
  if (!modules) return sendProjectsError(res, 'projects/identity-unavailable')
  const scope = getRequestProjectAccessScope(res)
  const restricted = scope && !scope.unrestricted ? scope : null
  const actor = await resolveProjectActor(req, res)
  const principal = effectiveTeamPrincipal(actor)
  const teamScope = principal ? await listMyWorkTeamScope(principal) : null
  const ownRequest = (actor.userId ?? actor.attestedUserId) === query.userId
  // Issue sections filter by readable project and Team inside their queries, so
  // counts and the 50-row limit only cover what the caller may see.
  const result = await service.getMyWork(
    params.organizationId,
    query.userId,
    modules,
    undefined,
    {
      readableProjectIds: restricted ? [...restricted.readableIds] : null,
      ...(teamScope
        ? {
            ...(!isEffectiveAdmin(actor)
              ? { readableTeamIds: teamScope.readable }
              : {}),
            memberTeamIds: ownRequest ? teamScope.member : [],
          }
        : {}),
      allowUnassignedWorkspace: restricted
        ? canReadSharedScope(actorFromRequest(req, res))
        : true,
    },
    { timeZone: await personalTimeZone(params.organizationId, query.userId) }
  )
  if (result.error === null && restricted) {
    result.data = {
      ...result.data,
      agenda: {
        ...result.data.agenda,
        items: result.data.agenda.items.filter(
          (item) =>
            item.projectId === null ||
            restricted.readableIds.has(item.projectId)
        ),
      },
      upcomingEvents: result.data.upcomingEvents.filter((event) =>
        restricted.readableIds.has(event.projectId)
      ),
    }
  }
  return sendProjectsResult(res, result)
}
