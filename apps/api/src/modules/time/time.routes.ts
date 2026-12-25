import { requireModules } from '../../http/module-access.js'
import { Router, type Request } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { routeResourceList } from '../list-views/resource-list.js'
import {
  attachOrganizationProjectScope,
  requireProjectAccessVia,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as controller from './time.controller.js'
import { timeEntryList, timesheetList } from './time-lists.js'
import * as repository from './time.repository.js'

async function projectIdForTimeEntry(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const entry = await repository.retrieveTimeEntry(
    tenant.id,
    String(req.params.timeEntryId ?? '')
  )
  return entry?.projectId ?? null
}

export function createTimeRouter(): Router {
  const router = Router({ mergeParams: true })
  const orgScope = attachOrganizationProjectScope()
  const guardTimeEntry = requireProjectAccessVia(
    projectIdForTimeEntry,
    undefined,
    { notFoundCode: 'projects/time-entry-not-found' }
  )

  router.post(
    '/time-entries/timer/start',
    [requireInternalKey, requireModules('time-tracking')],
    controller.startTimer
  )
  router.post(
    '/time-entries/timer/stop',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    controller.stopTimer
  )
  router.get(
    '/time-entries/timer/current',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    controller.currentTimer
  )
  routeResourceList(
    router,
    '/time-entries',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    timeEntryList,
    controller.listTimeEntries
  )
  router.post(
    '/time-entries',
    [requireInternalKey, requireModules('time-tracking')],
    controller.createTimeEntry
  )
  router.get(
    '/time-entries/:timeEntryId',
    [requireInternalKey, requireModules('time-tracking'), guardTimeEntry],
    controller.retrieveTimeEntry
  )
  router.patch(
    '/time-entries/:timeEntryId',
    [requireInternalKey, requireModules('time-tracking'), guardTimeEntry],
    controller.updateTimeEntry
  )
  router.delete(
    '/time-entries/:timeEntryId',
    [requireInternalKey, requireModules('time-tracking'), guardTimeEntry],
    controller.removeTimeEntry
  )
  routeResourceList(
    router,
    '/timesheets',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    timesheetList,
    controller.listTimesheets
  )
  router.post(
    '/timesheets',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    controller.createTimesheet
  )
  router.get(
    '/timesheets/:timesheetId',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    controller.retrieveTimesheet
  )
  router.post(
    '/timesheets/:timesheetId/submit',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    controller.submitTimesheet
  )
  router.post(
    '/timesheets/:timesheetId/approve',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    controller.approveTimesheet
  )
  router.post(
    '/timesheets/:timesheetId/reject',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    controller.rejectTimesheet
  )
  router.post(
    '/timesheets/:timesheetId/recall',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    controller.recallTimesheet
  )
  router.get(
    '/timesheets/:timesheetId/events',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    controller.listTimesheetEvents
  )
  router.get(
    '/time-summary',
    [requireInternalKey, requireModules('time-tracking'), orgScope],
    controller.getTimeSummary
  )

  return router
}
