import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './time.controller.js'

export function createTimeRouter(): Router {
  const router = Router({ mergeParams: true })

  router.post(
    '/time-entries/timer/start',
    [requireInternalKey, requireModules('time-tracking')],
    controller.startTimer
  )
  router.post(
    '/time-entries/timer/stop',
    [requireInternalKey, requireModules('time-tracking')],
    controller.stopTimer
  )
  router.get(
    '/time-entries/timer/current',
    [requireInternalKey, requireModules('time-tracking')],
    controller.currentTimer
  )
  router.get(
    '/time-entries',
    [requireInternalKey, requireModules('time-tracking')],
    controller.listTimeEntries
  )
  router.post(
    '/time-entries',
    [requireInternalKey, requireModules('time-tracking')],
    controller.createTimeEntry
  )
  router.get(
    '/time-entries/:timeEntryId',
    [requireInternalKey, requireModules('time-tracking')],
    controller.retrieveTimeEntry
  )
  router.patch(
    '/time-entries/:timeEntryId',
    [requireInternalKey, requireModules('time-tracking')],
    controller.updateTimeEntry
  )
  router.delete(
    '/time-entries/:timeEntryId',
    [requireInternalKey, requireModules('time-tracking')],
    controller.removeTimeEntry
  )
  router.get(
    '/timesheets',
    [requireInternalKey, requireModules('time-tracking')],
    controller.listTimesheets
  )
  router.post(
    '/timesheets',
    [requireInternalKey, requireModules('time-tracking')],
    controller.createTimesheet
  )
  router.get(
    '/timesheets/:timesheetId',
    [requireInternalKey, requireModules('time-tracking')],
    controller.retrieveTimesheet
  )
  router.post(
    '/timesheets/:timesheetId/submit',
    [requireInternalKey, requireModules('time-tracking')],
    controller.submitTimesheet
  )
  router.post(
    '/timesheets/:timesheetId/approve',
    [requireInternalKey, requireModules('time-tracking')],
    controller.approveTimesheet
  )
  router.post(
    '/timesheets/:timesheetId/reject',
    [requireInternalKey, requireModules('time-tracking')],
    controller.rejectTimesheet
  )
  router.post(
    '/timesheets/:timesheetId/recall',
    [requireInternalKey, requireModules('time-tracking')],
    controller.recallTimesheet
  )
  router.get(
    '/timesheets/:timesheetId/events',
    [requireInternalKey, requireModules('time-tracking')],
    controller.listTimesheetEvents
  )
  router.get(
    '/time-summary',
    [requireInternalKey, requireModules('time-tracking')],
    controller.getTimeSummary
  )

  return router
}
