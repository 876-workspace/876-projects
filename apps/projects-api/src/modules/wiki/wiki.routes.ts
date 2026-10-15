import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './wiki.controller.js'

export function createWikiRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get('/-/summaries', [requireInternalKey, requireModules('documentation')], controller.listPageSummaries)
  router.get('/', [requireInternalKey, requireModules('documentation')], controller.listPages)
  router.post('/', [requireInternalKey, requireModules('documentation')], controller.createPage)
  router.get('/:pageRef', [requireInternalKey, requireModules('documentation')], controller.retrievePage)
  router.patch('/:pageRef', [requireInternalKey, requireModules('documentation')], controller.updatePage)
  router.delete('/:pageRef', [requireInternalKey, requireModules('documentation')], controller.removePage)
  router.get(
    '/:pageRef/revisions',
    [requireInternalKey, requireModules('documentation')],
    controller.listRevisions
  )
  router.get(
    '/:pageRef/revisions/:revisionId',
    [requireInternalKey, requireModules('documentation')],
    controller.retrieveRevision
  )
  router.post(
    '/:pageRef/restore',
    [requireInternalKey, requireModules('documentation')],
    controller.restoreRevision
  )

  return router
}
