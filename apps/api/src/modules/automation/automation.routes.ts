import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import * as controller from './automation.controller.js'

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
  router.get(
    '/notifications',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    attachOrganizationProjectScope(),
    controller.listNotifications
  )
  router.get(
    '/notifications/counts',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    attachOrganizationProjectScope(),
    controller.getNotificationCounts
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
