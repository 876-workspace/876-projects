import { Router } from 'express'

import {
  requireInternalKey,
  requireOperatorReadOrInternal,
} from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as identity from './workspace-identity.controller.js'
import * as sharing from './public-sharing.controller.js'
import * as dependencyOrder from './dependency-order-policy.js'
import * as policy from './export-policy.js'
import * as controller from './tenants.controller.js'

export function createTenantsRouter(): Router {
  const router = Router()
  router.post('/ensure', requireInternalKey, controller.ensureTenant)
  const signed = requireInternalKeyOrSession({})
  router.get('/:organizationId/workspace-identity', signed, identity.read)
  router.put('/:organizationId/workspace-identity', requireInternalKeyOrSession({ permission: 'settings.edit' }), identity.write)
  router.get('/:organizationId/workspace-links/:key', signed, identity.resolveLink)
  const sharingAdmin = requireInternalKeyOrSession({ permission: 'settings.edit' })
  router.get('/:organizationId/public-sharing', sharingAdmin, sharing.read)
  router.put('/:organizationId/public-sharing', sharingAdmin, sharing.update)
  const admin = requireInternalKeyOrSession({ permission: 'settings.edit' })
  router.get('/:organizationId/export-policy', admin, policy.retrieve)
  router.put('/:organizationId/export-policy', admin, policy.update)
  router.get('/:organizationId/dependency-order-policy', admin, dependencyOrder.retrieve)
  router.put('/:organizationId/dependency-order-policy', admin, dependencyOrder.update)
  router.get('/:organizationId/export-policy/check', requireInternalKeyOrSession({}), policy.canExport)
  router.get(
    '/:organizationId',
    requireOperatorReadOrInternal,
    controller.retrieveTenant
  )

  return router
}
