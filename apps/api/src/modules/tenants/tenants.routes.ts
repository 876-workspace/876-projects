import { Router } from 'express'

import {
  requireInternalKey,
  requireOperatorReadOrInternal,
} from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as policy from './export-policy.js'
import * as controller from './tenants.controller.js'

export function createTenantsRouter(): Router {
  const router = Router()
  router.post('/ensure', requireInternalKey, controller.ensureTenant)
  const admin = requireInternalKeyOrSession({ permission: 'settings.edit' })
  router.get('/:organizationId/export-policy', admin, policy.retrieve)
  router.put('/:organizationId/export-policy', admin, policy.update)
  router.get('/:organizationId/export-policy/check', requireInternalKeyOrSession({}), policy.canExport)
  router.get(
    '/:organizationId',
    requireOperatorReadOrInternal,
    controller.retrieveTenant
  )

  return router
}
