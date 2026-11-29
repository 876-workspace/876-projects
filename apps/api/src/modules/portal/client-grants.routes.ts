import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { requireProjectAccessByMethod } from '../software/project-access.js'
import * as controller from './client-grants.controller.js'

export function createClientGrantsRouter(): Router {
  const router = Router({ mergeParams: true })
  const guard = [
    requireInternalKey,
    requireModules('client-portal'),
    requireProjectAccessByMethod,
  ]

  router.get('/', guard, controller.listGrants)
  router.post('/', guard, controller.inviteGrant)
  router.get('/:grantId', guard, controller.retrieveGrant)
  router.patch('/:grantId', guard, controller.updateGrant)
  router.post('/:grantId/revoke', guard, controller.revokeGrant)

  return router
}
