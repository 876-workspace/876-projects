import { Router } from 'express'
import { z } from 'zod'
import * as contracts from '@876/projects/host-contracts/billing'
import * as service from './billing.service.js'
import { hostRoute } from './host-route.js'

export function createBillingHostRouter() {
  const router = Router()
  hostRoute(router, '/billing/capabilities', z.tuple([]), service.capabilities)
  hostRoute(
    router,
    '/billing/projects/list',
    contracts.projectsListArgsSchema,
    service.projectsList
  )
  hostRoute(
    router,
    '/billing/projects/profitability',
    contracts.projectsProfitabilityArgsSchema,
    service.projectsProfitability
  )
  return router
}
