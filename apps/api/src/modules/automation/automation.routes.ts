import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import * as controller from './automation.controller.js'

export function createAutomationRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/automation-rules',
    [requireInternalKey, requireModules('automation')],
    controller.listRules
  )
  router.post(
    '/automation-rules',
    [requireInternalKey, requireModules('automation')],
    controller.createRule
  )
  router.get(
    '/automation-rules/:id',
    [requireInternalKey, requireModules('automation')],
    controller.retrieveRule
  )
  router.patch(
    '/automation-rules/:id',
    [requireInternalKey, requireModules('automation')],
    controller.updateRule
  )
  router.delete(
    '/automation-rules/:id',
    [requireInternalKey, requireModules('automation')],
    controller.removeRule
  )
  router.get(
    '/automation-rules/:id/runs',
    [requireInternalKey, requireModules('automation')],
    controller.listRuns
  )
  router.post(
    '/automation-rules/:id/test',
    [requireInternalKey, requireModules('automation')],
    controller.testRule
  )
  router.post(
    '/automation-rules/preview',
    [requireInternalKey, requireModules('automation')],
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
