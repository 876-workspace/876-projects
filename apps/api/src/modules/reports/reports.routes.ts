import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import * as controller from './reports.controller.js'

export function createReportsRouter(): Router {
  const router = Router({ mergeParams: true })
  const reportGuards = [
    requireInternalKey,
    requireModules('reports'),
    attachOrganizationProjectScope(),
  ]
  router.get(
    '/reports/definitions',
    reportGuards,
    controller.listReportDefinitions
  )
  router.post('/reports/run', reportGuards, controller.runReport)
  router.get('/reports/export', reportGuards, controller.exportReport)
  router.get(
    '/capacity',
    [requireInternalKey, requireModules('projects')],
    controller.listCapacities
  )
  router.post(
    '/capacity',
    [requireInternalKey, requireModules('projects')],
    controller.createCapacity
  )
  router.patch(
    '/capacity/:capacityId',
    [requireInternalKey, requireModules('projects')],
    controller.updateCapacity
  )
  router.delete(
    '/capacity/:capacityId',
    [requireInternalKey, requireModules('projects')],
    controller.removeCapacity
  )

  return router
}
