import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './followers.controller.js'

export function createFollowersRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get('/', requireInternalKey, controller.list)
  router.post('/', requireInternalKey, controller.follow)
  router.delete('/', requireInternalKey, controller.unfollow)

  // The acting user's own subscription, authorized by the subject's read access.
  const guard = [requireInternalKey, requireModules('projects')]
  router.get('/subscription', guard, controller.subscriptionStatus)
  router.put('/subscription', guard, controller.subscribe)
  router.delete('/subscription', guard, controller.unsubscribe)

  return router
}
