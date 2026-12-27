import type { NextFunction, Request, Response } from 'express'

import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { requestModules } from '../../http/module-access.js'
import { memoizeRequest } from '../../platform/request-memo.js'
import { startRequestReads } from '../home-dashboard/home-dashboard.request-reads.js'
import { loadTeamAccess } from '../teams/index.js'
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
function personalTimeZone(organizationId: string, userId: string) {
  return memoizeRequest(`time-zone:${organizationId}:${userId}`, () =>
    readTimeZone(organizationId, userId)
  )
}

async function readTimeZone(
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

/**
 * Starts what My Work reads whoever the caller is allowed to see, beside the
 * access check. Mount it after authentication; nothing is answered from it
 * before the controller has checked the caller.
 */
export function startMyWorkReads(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const { organizationId } = req.params
  const { userId } = req.query
  if (typeof organizationId === 'string' && typeof userId === 'string') {
    personalTimeZone(organizationId, userId).catch(() => {})
    // Only the schedule lists events.
    if (req.path.endsWith('/schedule'))
      service.startEventListReads(organizationId).catch(() => {})
  }
  // A session-tier request already carries its modules.
  if (getSessionPrincipal(res)) return next()
  startRequestReads(req, res, next)
}

/**
 * The person a My Work read is for and what the caller may read of it, or null
 * once the refusal has been sent.
 */
async function myWorkReader(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const { userId, subject } = myWorkQuerySchema.parse(req.query)
  const sessionUserId = getSessionUserId(res)
  // Seam for Team Work: a `subject` other than the caller is refused for now.
  if (
    (sessionUserId && userId !== sessionUserId) ||
    (subject !== undefined && subject !== (sessionUserId ?? userId))
  ) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  // The session tier already resolved effective modules; internal callers
  // resolve them once per request through the memoized module reader.
  const [modules, timeZone] = await Promise.all([
    getSessionPrincipal(res)?.modules ?? requestModules(req),
    personalTimeZone(organizationId, userId),
  ])
  if (!modules) {
    sendProjectsError(res, 'projects/identity-unavailable')
    return null
  }
  const scope = getRequestProjectAccessScope(res)
  const restricted = scope && !scope.unrestricted ? scope : null
  return { organizationId, userId, restricted, modules, timeZone }
}

export async function getMyWork(req: Request, res: Response) {
  const actor = await resolveProjectActor(req, res)
  const principal = effectiveTeamPrincipal(actor)
  const [reader, teamScope] = await Promise.all([
    myWorkReader(req, res),
    // The access check already read the Team rules when the scope needed them.
    principal
      ? (getRequestProjectAccessScope(res)?.teamAccess ??
        loadTeamAccess(principal))
      : null,
  ])
  if (!reader) return
  const { restricted, userId } = reader
  const ownRequest = (actor.userId ?? actor.attestedUserId) === userId
  // Issue sections filter by readable project and Team inside their queries, so
  // counts and the 50-row limit only cover what the caller may see.
  const result = await service.getMyWork(
    reader.organizationId,
    userId,
    reader.modules,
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
    { timeZone: reader.timeZone }
  )
  return sendProjectsResult(res, result)
}

/** What My Work reads from Work, asked for apart so it delays nothing else. */
export async function getMyWorkSchedule(req: Request, res: Response) {
  const reader = await myWorkReader(req, res)
  if (!reader) return
  const { restricted } = reader
  const result = await service.getMyWorkSchedule(
    reader.organizationId,
    reader.userId,
    reader.modules,
    undefined,
    {
      readableProjectIds: restricted ? [...restricted.readableIds] : null,
      timeZone: reader.timeZone,
    }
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
