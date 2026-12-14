import { Router } from 'express'

import {
  requireInternalKey,
  requireOperatorReadOrInternal,
} from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as identity from './workspace-identity.controller.js'
import * as controller from './tenants.controller.js'

export function createTenantsRouter(): Router {
  const router = Router()
  router.post('/ensure', requireInternalKey, controller.ensureTenant)
  const signed = requireInternalKeyOrSession({})
  router.get('/:organizationId/workspace-identity', signed, identity.read)
  router.put('/:organizationId/workspace-identity', requireInternalKeyOrSession({ permission: 'settings.edit' }), identity.write)
  router.get('/:organizationId/workspace-links/:key', signed, identity.resolveLink)
  router.get(
    '/:organizationId',
    requireOperatorReadOrInternal,
    controller.retrieveTenant
  )

  return router
}
