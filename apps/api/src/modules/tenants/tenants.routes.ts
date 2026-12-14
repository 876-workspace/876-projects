import { Router } from 'express'

import {
  requireInternalKey,
  requireOperatorReadOrInternal,
} from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as sharing from './public-sharing.controller.js'
import * as controller from './tenants.controller.js'

export function createTenantsRouter(): Router {
  const router = Router()
  router.post('/ensure', requireInternalKey, controller.ensureTenant)
  const sharingAdmin = requireInternalKeyOrSession({ permission: 'settings.edit' })
  router.get('/:organizationId/public-sharing', sharingAdmin, sharing.read)
  router.put('/:organizationId/public-sharing', sharingAdmin, sharing.update)
  router.get(
    '/:organizationId',
    requireOperatorReadOrInternal,
    controller.retrieveTenant
  )

  return router
}
