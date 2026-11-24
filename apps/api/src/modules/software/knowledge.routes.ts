import { Router } from 'express'

import { requireModules } from '../../http/module-access.js'
import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './knowledge.controller.js'

/** Agreed behaviour of one project: statements, examples, settings and lifecycles. */
export function createKnowledgeRouter(): Router {
  const router = Router({ mergeParams: true })
  const guard = [requireInternalKey, requireModules('documentation')]
  router.get('/statements', guard, controller.listStatements)
  router.post('/statements', guard, controller.createStatement)
  router.get('/statements/:id', guard, controller.getStatement)
  router.patch('/statements/:id', guard, controller.updateStatement)
  router.get('/statements/:id/history', guard, controller.statementHistory)
  router.get('/examples', guard, controller.listExamples)
  router.post('/examples', guard, controller.createExample)
  router.get('/examples/:id', guard, controller.getExample)
  router.patch('/examples/:id', guard, controller.updateExample)
  router.get('/settings', guard, controller.listSettings)
  router.put('/settings', guard, controller.upsertSetting)
  router.get('/settings/:entityRef', guard, controller.getSetting)
  router.get('/lifecycles', guard, controller.listLifecycles)
  router.put('/lifecycles', guard, controller.replaceLifecycle)
  router.get('/lifecycles/:entityRef', guard, controller.getLifecycle)
  return router
}
