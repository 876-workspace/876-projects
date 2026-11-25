import { Router } from 'express'

import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { organizationDocsTeamAuthorization } from '../docs/docs-team-authorization.js'
import * as controller from './glossary.controller.js'

/** The shared language of an organization and its repository-written sources. */
export function createGlossaryRouter(): Router {
  const router = Router({ mergeParams: true })
  const readGuard = [
    requireInternalKeyOrSession({
      module: 'documentation',
      anyPermission: ['projects.view', 'docs.maintain'],
    }),
    organizationDocsTeamAuthorization(),
  ]
  const writeGuard = [
    requireInternalKeyOrSession({
      module: 'documentation',
      permission: 'docs.maintain',
    }),
    organizationDocsTeamAuthorization(),
  ]
  router.get('/glossary-terms', readGuard, controller.listTerms)
  router.post('/glossary-terms', writeGuard, controller.createTerm)
  router.get('/glossary-terms/:id', readGuard, controller.getTerm)
  router.patch('/glossary-terms/:id', writeGuard, controller.updateTerm)
  router.get('/knowledge-sources', readGuard, controller.listSources)
  router.put('/knowledge-sources', writeGuard, controller.upsertSource)
  router.post('/knowledge-sources/sync', writeGuard, controller.syncSources)
  router.get('/knowledge-sources/:id', readGuard, controller.getSource)
  router.patch('/knowledge-sources/:id', writeGuard, controller.rebindSource)
  return router
}
