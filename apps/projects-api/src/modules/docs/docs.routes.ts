import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './docs.controller.js'

export function createDocsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.post(
    '/area/prepare',
    [requireInternalKey, requireModules('documentation')],
    controller.areaPrepare
  )
  router.post(
    '/area/publish',
    [requireInternalKey, requireModules('documentation')],
    controller.areaPublish
  )
  router.get(
    '/runs/:runId/observation',
    [requireInternalKey, requireModules('documentation')],
    controller.pending
  )
  router.post(
    '/references/collect',
    [requireInternalKey, requireModules('documentation')],
    controller.collect
  )
  router.put(
    '/errors/:code',
    [requireInternalKey, requireModules('documentation')],
    controller.annotate
  )
  router.post(
    '/area-context',
    [requireInternalKey, requireModules('documentation')],
    controller.areaContext
  )
  router.post(
    '/revisions/:revisionId/publish',
    [requireInternalKey, requireModules('documentation')],
    controller.publish
  )

  router.post(
    '/context',
    [requireInternalKey, requireModules('documentation')],
    controller.readContext
  )
  router.post(
    '/apply',
    [requireInternalKey, requireModules('documentation')],
    controller.apply
  )
  router.post(
    '/check',
    [requireInternalKey, requireModules('documentation')],
    controller.checkUnits
  )
  router.post(
    '/units',
    [requireInternalKey, requireModules('documentation')],
    controller.writeUnits
  )
  const readDocs = [requireInternalKey, requireModules('documentation')]
  router.get('/project-config', readDocs, controller.getProjectConfig)
  router.put('/project-config', readDocs, controller.updateProjectConfig)
  router.get('/coverage', readDocs, controller.coverage)
  router.get('/pages', readDocs, controller.listNav)
  router.get('/pages/by-key', readDocs, controller.retrieveByKey)
  router.get('/pages/:pageRef', readDocs, controller.retrieve)
  router.get('/pages/:pageRef/revisions', readDocs, controller.listRevisions)
  router.get('/pages/:pageRef/review', readDocs, controller.reviewDraft)
  router.get('/search', readDocs, controller.search)
  router.post(
    '/merge-reconcile',
    [requireInternalKey, requireModules('documentation')],
    controller.merge
  )

  return router
}
