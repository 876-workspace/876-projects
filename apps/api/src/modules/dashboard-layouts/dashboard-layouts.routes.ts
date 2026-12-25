import { Router } from 'express'

import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as controller from './dashboard-layouts.controller.js'

export function createDashboardLayoutsRouter(): Router {
  const router = Router({ mergeParams: true })
  const guard = requireInternalKeyOrSession({})
  router.get('/dashboard-layouts/:surface', guard, controller.retrieve)
  router.put('/dashboard-layouts/:surface', guard, controller.save)
  router.delete('/dashboard-layouts/:surface', guard, controller.reset)
  return router
}
