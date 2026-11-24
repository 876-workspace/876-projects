import { Router } from 'express'

import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as controller from './behaviour.controller.js'

/** What changed in agreed behaviour, in plain words, for one project. */
export function createBehaviourRouter(): Router {
  const router = Router({ mergeParams: true })
  const guard = requireInternalKeyOrSession({ module: 'documentation' })
  router.get('/', guard, controller.list)
  router.post('/', guard, controller.create)
  router.get('/:id', guard, controller.retrieve)
  router.patch('/:id', guard, controller.update)
  return router
}
