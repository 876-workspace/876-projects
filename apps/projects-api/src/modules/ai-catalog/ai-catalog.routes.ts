import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './ai-catalog.controller.js'

export function createAiCatalogRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/delivery/ai-catalog/providers',
    requireInternalKey,
    controller.listProviders
  )
  router.get(
    '/delivery/ai-catalog/harnesses',
    requireInternalKey,
    controller.listHarnesses
  )
  router.get(
    '/delivery/ai-catalog/models',
    requireInternalKey,
    controller.listModels
  )
  router.get(
    '/delivery/ai-catalog/routes',
    requireInternalKey,
    controller.listRoutes
  )
  router.get(
    '/delivery/ai-catalog/harness-routes',
    requireInternalKey,
    controller.listHarnessRoutes
  )
  router.post(
    '/delivery/ai-catalog/resolve',
    requireInternalKey,
    controller.resolveAttribution
  )

  return router
}
