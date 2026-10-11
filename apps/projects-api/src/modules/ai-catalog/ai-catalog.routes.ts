import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './ai-catalog.controller.js'

export function createAiCatalogRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/delivery/ai-catalog/usage/:kind/:key',
    requireInternalKey,
    controller.getCatalogUsage
  )
  router.get(
    '/delivery/ai-catalog/provider-models',
    requireInternalKey,
    controller.listProviderModels
  )
  router.post(
    '/delivery/ai-catalog/observations/:id/reconcile',
    requireInternalKey,
    controller.reconcileObservation
  )
  router.get(
    '/delivery/ai-catalog/runtime-options',
    requireInternalKey,
    controller.getRuntimeOptions
  )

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
  router.get(
    '/delivery/ai-catalog/organizations',
    requireInternalKey,
    controller.listOrganizations
  )
  router.get(
    '/delivery/ai-catalog/harness-models',
    requireInternalKey,
    controller.listHarnessModels
  )
  router.get(
    '/delivery/ai-catalog/observations',
    requireInternalKey,
    controller.listObservations
  )
  router.post(
    '/delivery/ai-catalog/resolve',
    requireInternalKey,
    controller.resolveAttribution
  )
  router.get(
    '/delivery/ai-catalog/providers/:key',
    requireInternalKey,
    controller.getProvider
  )
  router.get(
    '/delivery/ai-catalog/harnesses/:key',
    requireInternalKey,
    controller.getHarness
  )
  router.get(
    '/delivery/ai-catalog/models/:key',
    requireInternalKey,
    controller.getModel
  )
  router.get(
    '/delivery/ai-catalog/routes/:key',
    requireInternalKey,
    controller.getRoute
  )
  router.get(
    '/delivery/ai-catalog/organizations/:key',
    requireInternalKey,
    controller.getOrganization
  )
  router.get(
    '/delivery/ai-catalog/harness-models/:id',
    requireInternalKey,
    controller.getHarnessModel
  )

  return router
}
