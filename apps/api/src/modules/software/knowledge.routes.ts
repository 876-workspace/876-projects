import { Router } from 'express'

import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { docsTeamAuthorization } from '../docs/docs-team-authorization.js'
import * as controller from './knowledge.controller.js'

/** Agreed behaviour of one project: statements, examples, settings and lifecycles. */
export function createKnowledgeRouter(): Router {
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
  router.get('/statements', readGuard, controller.listStatements)
  router.post('/statements', writeGuard, controller.createStatement)
  router.get('/statements/:id', readGuard, controller.getStatement)
  router.patch('/statements/:id', writeGuard, controller.updateStatement)
  router.get('/statements/:id/history', readGuard, controller.statementHistory)
  router.get('/examples', readGuard, controller.listExamples)
  router.post('/examples', writeGuard, controller.createExample)
  router.get('/examples/:id', readGuard, controller.getExample)
  router.patch('/examples/:id', writeGuard, controller.updateExample)
  router.get('/settings', readGuard, controller.listSettings)
  router.put('/settings', writeGuard, controller.upsertSetting)
  router.get('/settings/:entityRef', readGuard, controller.getSetting)
  router.get('/lifecycles', readGuard, controller.listLifecycles)
  router.put('/lifecycles', writeGuard, controller.replaceLifecycle)
  router.get('/lifecycles/:entityRef', readGuard, controller.getLifecycle)
  return router
}
