import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import * as controller from './statistics.controller.js'

export function createStatisticsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/metrics/definitions',
    requireInternalKey,
    attachOrganizationProjectScope(),
    controller.listDefinitions
  )
  router.post(
    '/metrics/query',
    requireInternalKey,
    attachOrganizationProjectScope(),
    controller.query
  )
  return router
}
