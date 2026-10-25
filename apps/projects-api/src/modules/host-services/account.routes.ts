import { Router } from 'express'
import * as contracts from '@876/projects/host-contracts/account'
import * as service from './account.service.js'
import { hostRoute } from './host-route.js'

export function createAccountHostRouter() {
  const router = Router()
  hostRoute(
    router,
    '/account/app-memberships/me/retrieve',
    contracts.appMembershipsMeRetrieveArgsSchema,
    service.appMembershipsMeRetrieve
  )
  return router
}
