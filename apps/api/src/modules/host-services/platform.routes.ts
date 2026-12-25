import { Router } from 'express'
import { accessStartArgsSchema } from '@876/projects/host-contracts/access'
import * as contracts from '@876/projects/host-contracts/platform'
import { accessStart } from './access.service.js'
import * as service from './platform.service.js'
import { hostRoute } from './host-route.js'

export function createPlatformHostRouter() {
  const router = Router()
  hostRoute(
    router,
    '/platform/access/start',
    accessStartArgsSchema,
    accessStart
  )
  hostRoute(
    router,
    '/platform/users/retrieve',
    contracts.usersRetrieveArgsSchema,
    service.usersRetrieve
  )
  hostRoute(
    router,
    '/platform/memberships/list-routing',
    contracts.membershipsListRoutingArgsSchema,
    service.membershipsListRouting
  )
  hostRoute(
    router,
    '/platform/subscriptions/retrieve',
    contracts.subscriptionsRetrieveArgsSchema,
    service.subscriptionsRetrieve
  )
  hostRoute(
    router,
    '/platform/subscriptions/create',
    contracts.subscriptionsCreateArgsSchema,
    service.subscriptionsCreate
  )
  hostRoute(
    router,
    '/platform/organizations/create',
    contracts.organizationsCreateArgsSchema,
    service.organizationsCreate
  )
  hostRoute(
    router,
    '/platform/provisioning/retrieve-published',
    contracts.provisioningRetrievePublishedArgsSchema,
    service.provisioningRetrievePublished
  )
  hostRoute(
    router,
    '/platform/features/evaluate',
    contracts.featuresEvaluateArgsSchema,
    service.featuresEvaluate
  )
  hostRoute(
    router,
    '/platform/features/evaluate-details',
    contracts.featuresEvaluateDetailsArgsSchema,
    service.featuresEvaluateDetails
  )
  return router
}
