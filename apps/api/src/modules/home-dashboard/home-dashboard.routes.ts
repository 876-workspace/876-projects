import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import * as controller from './home-dashboard.controller.js'

export function createHomeDashboardRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/home-dashboard',
    requireInternalKey,
    attachOrganizationProjectScope(),
    controller.retrieveHomeDashboard
  )
  return router
}
