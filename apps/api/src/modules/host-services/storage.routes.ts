import { Router } from 'express'
import * as contracts from '@876/projects/host-contracts/storage'
import * as service from './storage.service.js'
import { hostRoute } from './host-route.js'

export function createStorageHostRouter() {
  const router = Router()
  hostRoute(
    router,
    '/storage/files/retrieve',
    contracts.filesRetrieveArgsSchema,
    service.filesRetrieve
  )
  hostRoute(
    router,
    '/storage/files/create-read-url',
    contracts.filesCreateReadUrlArgsSchema,
    service.filesCreateReadUrl
  )
  hostRoute(
    router,
    '/storage/files/delete',
    contracts.filesDeleteArgsSchema,
    service.filesDelete
  )
  hostRoute(
    router,
    '/storage/uploads/create',
    contracts.uploadsCreateArgsSchema,
    service.uploadsCreate
  )
  hostRoute(
    router,
    '/storage/uploads/complete',
    contracts.uploadsCompleteArgsSchema,
    service.uploadsComplete
  )
  hostRoute(
    router,
    '/storage/resource-links/list',
    contracts.resourceLinksListArgsSchema,
    service.resourceLinksList
  )
  hostRoute(
    router,
    '/storage/resource-links/create',
    contracts.resourceLinksCreateArgsSchema,
    service.resourceLinksCreate
  )
  hostRoute(
    router,
    '/storage/resource-links/delete',
    contracts.resourceLinksDeleteArgsSchema,
    service.resourceLinksDelete
  )
  return router
}
