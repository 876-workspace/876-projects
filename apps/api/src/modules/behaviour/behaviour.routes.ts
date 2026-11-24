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
  router.get('/:id', readGuard, controller.retrieve)
  router.patch('/:id', writeGuard, controller.update)
  return router
}
