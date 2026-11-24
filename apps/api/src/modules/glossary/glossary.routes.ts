import { Router } from 'express'

import { requireModules } from '../../http/module-access.js'
import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './glossary.controller.js'

/** The shared language of an organization and its repository-written sources. */
export function createGlossaryRouter(): Router {
  const router = Router({ mergeParams: true })
  const guard = [requireInternalKey, requireModules('documentation')]
  router.get('/glossary-terms', guard, controller.listTerms)
  router.post('/glossary-terms', guard, controller.createTerm)
  router.get('/glossary-terms/:id', guard, controller.getTerm)
  router.patch('/glossary-terms/:id', guard, controller.updateTerm)
  router.get('/knowledge-sources', guard, controller.listSources)
  router.put('/knowledge-sources', guard, controller.upsertSource)
  router.get('/knowledge-sources/:id', guard, controller.getSource)
  return router
}
