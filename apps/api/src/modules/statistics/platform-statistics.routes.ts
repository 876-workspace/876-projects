import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './platform-statistics.controller.js'

/** Counts across every organization, for operators. Internal key only. */
export function createPlatformStatisticsRouter(): Router {
  const router = Router()
  router.get(
    '/metrics/definitions',
    requireInternalKey,
    controller.listDefinitions
  )
  router.post('/metrics/query', requireInternalKey, controller.query)
  return router
}
