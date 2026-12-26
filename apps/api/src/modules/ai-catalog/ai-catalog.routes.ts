import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { routeResourceList } from '../list-views/resource-list.js'
import { aiModelList } from './ai-model-view.js'
import * as controller from './ai-catalog.controller.js'

export function createAiCatalogRouter(): Router {
  const router = Router({ mergeParams: true })
  routeResourceList(
    router,
    '/delivery/ai-models',
    [requireInternalKey, requireModules('delivery')],
    aiModelList
  )
  router.get(
    '/delivery/ai-catalog/search',
    [requireInternalKey, requireModules('delivery')],
    controller.searchCatalog
  )
  router.get(
    '/delivery/ai-catalog/families',
    [requireInternalKey, requireModules('delivery')],
    controller.listFamilies
  )
  router.get(
    '/delivery/ai-catalog/families/:key',
    [requireInternalKey, requireModules('delivery')],
    controller.getFamily
  )
  router.get(
    '/delivery/ai-catalog/developers',
    [requireInternalKey, requireModules('delivery')],
    controller.listDevelopers
  )
  router.get(
    '/delivery/ai-catalog/developers/:key',
    [requireInternalKey, requireModules('delivery')],
    controller.getDeveloper
  )
  router.get(
    '/delivery/ai-catalog/usage/:kind/:key',
    [requireInternalKey, requireModules('delivery')],
    controller.getCatalogUsage
  )
  router.get(
    '/delivery/ai-catalog/provider-models',
    [requireInternalKey, requireModules('delivery')],
    controller.listProviderModels
  )
  router.post(
    '/delivery/ai-catalog/observations/:id/reconcile',
    [requireInternalKey, requireModules('delivery')],
    controller.reconcileObservation
  )
  router.post(
    '/delivery/ai-catalog/observations/:id/lookup',
    [requireInternalKey, requireModules('delivery')],
    controller.lookupObservation
  )
  router.get(
    '/delivery/ai-catalog/sync-status',
    [requireInternalKey, requireModules('delivery')],
    controller.getSyncStatus
  )
  router.get(
    '/delivery/ai-catalog/deprecations',
    [requireInternalKey, requireModules('delivery')],
    controller.listDeprecations
  )
  router.get(
    '/delivery/ai-catalog/runtime-options',
    [requireInternalKey, requireModules('delivery')],
    controller.getRuntimeOptions
  )

  router.get(
    '/delivery/ai-catalog/providers',
    [requireInternalKey, requireModules('delivery')],
    controller.listProviders
  )
  router.get(
    '/delivery/ai-catalog/harnesses',
    [requireInternalKey, requireModules('delivery')],
    controller.listHarnesses
  )
  router.get(
    '/delivery/ai-catalog/models',
    [requireInternalKey, requireModules('delivery')],
    controller.listModels
  )
  router.get(
    '/delivery/ai-catalog/routes',
    [requireInternalKey, requireModules('delivery')],
    controller.listRoutes
  )
  router.get(
    '/delivery/ai-catalog/harness-routes',
    [requireInternalKey, requireModules('delivery')],
    controller.listHarnessRoutes
  )
  router.get(
    '/delivery/ai-catalog/organizations',
    [requireInternalKey, requireModules('delivery')],
    controller.listOrganizations
  )
  router.get(
    '/delivery/ai-catalog/harness-models',
    [requireInternalKey, requireModules('delivery')],
    controller.listHarnessModels
  )
  router.get(
    '/delivery/ai-catalog/observations',
    [requireInternalKey, requireModules('delivery')],
    controller.listObservations
  )
  router.post(
    '/delivery/ai-catalog/resolve',
    [requireInternalKey, requireModules('delivery')],
    controller.resolveAttribution
  )
  router.get(
    '/delivery/ai-catalog/providers/:key',
    [requireInternalKey, requireModules('delivery')],
    controller.getProvider
  )
  router.get(
    '/delivery/ai-catalog/harnesses/:key',
    [requireInternalKey, requireModules('delivery')],
    controller.getHarness
  )
  router.get(
    '/delivery/ai-catalog/model-prices',
    [requireInternalKey, requireModules('delivery')],
    controller.listModelPricesBatch
  )
  router.get(
    '/delivery/ai-catalog/models/:key/prices',
    [requireInternalKey, requireModules('delivery')],
    controller.listModelPrices
  )
  router.get(
    '/delivery/ai-catalog/models/:key',
    [requireInternalKey, requireModules('delivery')],
    controller.getModel
  )
  router.get(
    '/delivery/ai-catalog/routes/:key',
    [requireInternalKey, requireModules('delivery')],
    controller.getRoute
  )
  router.get(
    '/delivery/ai-catalog/organizations/:key',
    [requireInternalKey, requireModules('delivery')],
    controller.getOrganization
  )
  router.get(
    '/delivery/ai-catalog/harness-models/:id',
    [requireInternalKey, requireModules('delivery')],
    controller.getHarnessModel
  )

  return router
}
