import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './reactions.controller.js'

export function createReactionsRouter(): Router {
  const router = Router({ mergeParams: true })
  const guard = [requireInternalKey, requireModules('projects')]

  router.get('/', guard, controller.list)
  router.post('/toggle', guard, controller.toggle)

  return router
}
