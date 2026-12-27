import { requireModules } from '../../http/module-access.js'
import { Router, type Request } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import {
  attachOrganizationProjectScope,
  requireProjectAccessVia,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as controller from './calendar.controller.js'
import * as repository from './calendar.repository.js'

async function projectIdForEvent(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const link = await repository.retrieveEventLink(
    tenant.id,
    String(req.params.eventId ?? '')
  )
  return link?.projectId ?? null
}

export function createCalendarRouter(): Router {
  const router = Router({ mergeParams: true })
  const orgScope = attachOrganizationProjectScope()
  const guardEvent = requireProjectAccessVia(projectIdForEvent, undefined, {
    notFoundCode: 'projects/event-not-found',
  })

  router.get(
    '/events',
    [requireInternalKey, requireModules('calendar'), orgScope],
    controller.listEvents
  )
  router.post(
    '/events',
    [requireInternalKey, requireModules('calendar')],
    controller.createEvent
  )
  router.get(
    '/events/:eventId',
    [requireInternalKey, requireModules('calendar'), guardEvent],
    controller.retrieveEvent
  )
  router.patch(
    '/events/:eventId',
    [requireInternalKey, requireModules('calendar'), guardEvent],
    controller.updateEvent
  )
  router.delete(
    '/events/:eventId',
    [requireInternalKey, requireModules('calendar'), guardEvent],
    controller.removeEvent
  )
  router.post(
    '/events/:eventId/attendees',
    [requireInternalKey, requireModules('calendar'), guardEvent],
    controller.addAttendee
  )
  router.patch(
    '/events/:eventId/attendees/:userId',
    [requireInternalKey, requireModules('calendar'), guardEvent],
    controller.respondAttendee
  )
  router.delete(
    '/events/:eventId/attendees/:userId',
    [requireInternalKey, requireModules('calendar'), guardEvent],
    controller.removeAttendee
  )
  router.get(
    '/reminders/due',
    [requireInternalKey, requireModules('calendar')],
    controller.listDueReminders
  )
  router.get(
    '/reminders',
    [requireInternalKey, requireModules('calendar')],
    controller.listReminders
  )
  router.post(
    '/reminders',
    [requireInternalKey, requireModules('calendar')],
    controller.createReminder
  )
  router.patch(
    '/reminders/:reminderId',
    [requireInternalKey, requireModules('calendar')],
    controller.updateReminder
  )
  router.delete(
    '/reminders/:reminderId',
    [requireInternalKey, requireModules('calendar')],
    controller.removeReminder
  )
  router.get(
    '/calendar',
    [requireInternalKey, requireModules('calendar'), orgScope],
    controller.getCalendar
  )
  router.get(
    '/my-work',
    requireInternalKeyOrSession({
      anyPermission: ['projects.view', 'issues.view', 'delivery.view'],
    }),
    controller.startMyWorkReads,
    attachOrganizationProjectScope({ loadTeams: true }),
    controller.getMyWork
  )
  router.get(
    '/my-work/schedule',
    requireInternalKeyOrSession({
      anyPermission: ['projects.view', 'issues.view', 'delivery.view'],
    }),
    controller.startMyWorkReads,
    attachOrganizationProjectScope(),
    controller.getMyWorkSchedule
  )

  return router
}
