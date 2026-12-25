import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { routeResourceList } from '../list-views/resource-list.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import { webhookDeliveryList } from './delivery-list.js'
import * as controller from './webhooks.controller.js'

/** The delivery history of one endpoint, on views. */
export function createWebhooksRouter(): Router {
  const router = Router({ mergeParams: true })
  routeResourceList(
    router,
    '/webhook-deliveries',
    [
      requireInternalKey,
      requireModules('integrations'),
      attachOrganizationProjectScope(),
    ],
    webhookDeliveryList
  )
  return router
}

export function createWebhooksInternalRouter(): Router {
  const router = Router()
  router.post(
    '/webhook-deliveries/:deliveryId/replay',
    requireInternalKey,
    controller.replayDelivery
  )
  return router
}
