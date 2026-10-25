import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './home-dashboard.controller.js'

export function createHomeDashboardRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/home-dashboard',
    requireInternalKey,
    controller.retrieveHomeDashboard
  )
  return router
}
