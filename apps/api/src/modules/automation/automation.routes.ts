import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import { routeResourceList } from '../list-views/resource-list.js'
import { notificationList } from './notification-list.js'
import { automationRunList } from './run-list.js'
import * as controller from './automation.controller.js'

/** The Inbox counts and the view counts share a path; only the former name a user. */
const notificationCounts: typeof notificationList.counts = (req, res) =>
  req.query.userId === undefined
    ? notificationList.counts(req, res)
    : controller.getNotificationCounts(req, res)

export function createAutomationRouter(): Router {
  const router = Router({ mergeParams: true })
  const orgScope = attachOrganizationProjectScope()

  router.get(
    '/automation-rules',
    [requireInternalKey, requireModules('automation'), orgScope],
    controller.listRules
  )
  router.post(
    '/automation-rules',
    [requireInternalKey, requireModules('automation'), orgScope],
    controller.createRule
  )
  router.get(
    '/automation-rules/:id',
    [requireInternalKey, requireModules('automation'), orgScope],
    controller.retrieveRule
  )
  router.patch(
    '/automation-rules/:id',
    [requireInternalKey, requireModules('automation'), orgScope],
    controller.updateRule
  )
  router.delete(
    '/automation-rules/:id',
    [requireInternalKey, requireModules('automation'), orgScope],
    controller.removeRule
  )
  router.get(
    '/automation-rules/:id/runs',
    [requireInternalKey, requireModules('automation'), orgScope],
    controller.listRuns
  )
  router.post(
    '/automation-rules/:id/test',
    [requireInternalKey, requireModules('automation'), orgScope],
    controller.testRule
  )
  router.post(
    '/automation-rules/preview',
    [requireInternalKey, requireModules('automation'), orgScope],
    controller.previewRules
  )
  routeResourceList(
    router,
    '/automation-runs',
    [requireInternalKey, requireModules('automation'), orgScope],
    automationRunList
  )
  routeResourceList(
    router,
    '/notifications',
    [
      requireInternalKeyOrSession({
        module: 'projects',
        permission: 'projects.view',
      }),
      attachOrganizationProjectScope(),
    ],
    { ...notificationList, counts: notificationCounts },
    controller.listNotifications
  )
  router.post(
    '/notifications/done',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    attachOrganizationProjectScope(),
    controller.markNotificationsDone
  )
  router.post(
    '/notifications/:id/done',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    attachOrganizationProjectScope(),
    controller.doneNotification
  )
  router.post(
    '/notifications/:id/undone',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    attachOrganizationProjectScope(),
    controller.undoneNotification
  )
  router.post(
    '/notifications/:id/snooze',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    attachOrganizationProjectScope(),
    controller.snoozeNotification
  )
  router.post(
    '/notifications/:id/read',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    attachOrganizationProjectScope(),
    controller.readNotification
  )
  const preferenceGuard = requireInternalKeyOrSession({
    module: 'projects',
    permission: 'projects.view',
  })
  router.get(
    '/notification-preferences',
    preferenceGuard,
    controller.getNotificationPreferences
  )
  router.put(
    '/notification-preferences',
    preferenceGuard,
    controller.updateNotificationPreferences
  )

  return router
}
