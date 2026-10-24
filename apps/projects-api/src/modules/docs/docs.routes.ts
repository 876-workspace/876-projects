import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { docsTeamAuthorization } from './docs-team-authorization.js'
import * as controller from './docs.controller.js'

export function createDocsRouter(): Router {
  const router = Router({ mergeParams: true })
  const docsAccess = [
    requireInternalKey,
    requireModules('documentation'),
    docsTeamAuthorization(),
  ]
  router.post('/area/prepare', docsAccess, controller.areaPrepare)
  router.post('/area/publish', docsAccess, controller.areaPublish)
  router.get('/runs/:runId/observation', docsAccess, controller.pending)
  router.post('/references/collect', docsAccess, controller.collect)
  router.put('/errors/:code', docsAccess, controller.annotate)
  router.post('/area-context', docsAccess, controller.areaContext)
  router.post('/revisions/:revisionId/publish', docsAccess, controller.publish)

  router.post('/context', docsAccess, controller.readContext)
  router.post('/apply', docsAccess, controller.apply)
  router.post('/check', docsAccess, controller.checkUnits)
  router.post('/units', docsAccess, controller.writeUnits)
  const readDocs = docsAccess
  router.get('/project-config', readDocs, controller.getProjectConfig)
  router.put('/project-config', readDocs, controller.updateProjectConfig)
  router.get('/coverage', readDocs, controller.coverage)
  router.get('/pages', readDocs, controller.listNav)
  router.get('/pages/by-key', readDocs, controller.retrieveByKey)
  router.get('/pages/:pageRef', readDocs, controller.retrieve)
  router.get('/pages/:pageRef/revisions', readDocs, controller.listRevisions)
  router.get('/pages/:pageRef/review', readDocs, controller.reviewDraft)
  router.get('/search', readDocs, controller.search)
  router.post('/merge-reconcile', docsAccess, controller.merge)

  return router
}
