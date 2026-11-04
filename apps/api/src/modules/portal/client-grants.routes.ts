import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './client-grants.controller.js'

export function createClientGrantsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/',
    [requireInternalKey, requireModules('client-portal')],
    controller.listGrants
  )
  router.post(
    '/',
    [requireInternalKey, requireModules('client-portal')],
    controller.inviteGrant
  )
  router.get(
    '/:grantId',
    [requireInternalKey, requireModules('client-portal')],
    controller.retrieveGrant
  )
  router.patch(
    '/:grantId',
    [requireInternalKey, requireModules('client-portal')],
    controller.updateGrant
  )
  router.post(
    '/:grantId/revoke',
    [requireInternalKey, requireModules('client-portal')],
    controller.revokeGrant
  )

  return router
}
