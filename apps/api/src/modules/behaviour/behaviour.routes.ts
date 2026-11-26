import { Router } from 'express'

import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { docsTeamAuthorization } from '../docs/docs-team-authorization.js'
import * as controller from './behaviour.controller.js'

/** What changed in agreed behaviour, in plain words, for one project. */
export function createBehaviourRouter(): Router {
  const router = Router({ mergeParams: true })
  const readGuard = [
    requireInternalKeyOrSession({
      module: 'documentation',
      anyPermission: ['projects.view', 'docs.maintain'],
    }),
    docsTeamAuthorization(),
  ]
  const writeGuard = [
    requireInternalKeyOrSession({
      module: 'documentation',
      permission: 'docs.maintain',
    }),
    docsTeamAuthorization(),
  ]
  router.get('/', readGuard, controller.list)
  router.post('/', writeGuard, controller.create)
  router.post('/check', readGuard, controller.check)
  router.post('/plan-check', writeGuard, controller.planCheck)
  router.post('/pr-check', readGuard, controller.prCheck)
  router.get('/:id', readGuard, controller.retrieve)
  router.patch('/:id', writeGuard, controller.update)
  router.post('/:id/surprise', writeGuard, controller.surprise)
  return router
}
