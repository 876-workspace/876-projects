import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import * as controller from './home-dashboard.controller.js'
import { startRequestReads } from './home-dashboard.request-reads.js'

export function createHomeDashboardRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/home-dashboard',
    requireInternalKey,
    startRequestReads,
    attachOrganizationProjectScope({ loadTeams: true }),
    controller.retrieveHomeDashboard
  )
  return router
}
