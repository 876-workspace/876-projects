import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as controller from './calendar.controller.js'

export function createCalendarRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/events',
    [requireInternalKey, requireModules('calendar')],
    controller.listEvents
  )
  router.post(
    '/events',
    [requireInternalKey, requireModules('calendar')],
    controller.createEvent
  )
  router.get(
    '/events/:eventId',
    [requireInternalKey, requireModules('calendar')],
    controller.retrieveEvent
  )
  router.patch(
    '/events/:eventId',
    [requireInternalKey, requireModules('calendar')],
    controller.updateEvent
  )
  router.delete(
    '/events/:eventId',
    [requireInternalKey, requireModules('calendar')],
    controller.removeEvent
  )
  router.post(
    '/events/:eventId/attendees',
    [requireInternalKey, requireModules('calendar')],
    controller.addAttendee
  )
  router.patch(
    '/events/:eventId/attendees/:userId',
    [requireInternalKey, requireModules('calendar')],
    controller.respondAttendee
  )
  router.delete(
    '/events/:eventId/attendees/:userId',
    [requireInternalKey, requireModules('calendar')],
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
    [requireInternalKey, requireModules('calendar')],
    controller.getCalendar
  )
  router.get(
    '/my-work',
    requireInternalKeyOrSession({
      anyPermission: ['projects.view', 'issues.view', 'delivery.view'],
    }),
    controller.getMyWork
  )

  return router
}
