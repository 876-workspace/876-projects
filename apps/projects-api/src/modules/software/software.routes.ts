import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './software.controller.js'

export function createSoftwareRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get('/', requireInternalKey, controller.list)
  router.post('/', requireInternalKey, controller.upsert)
  router.post('/reconcile', requireInternalKey, controller.reconcile)
  router.get('/change-tour', requireInternalKey, controller.tour)
  router.get('/overview', requireInternalKey, controller.overview)
  router.get('/:entityRef', requireInternalKey, controller.retrieve)
  router.get('/:entityRef/detail', requireInternalKey, controller.detail)
  router.post('/:entityRef/review', requireInternalKey, controller.review)
  router.post('/:entityRef/relations', requireInternalKey, controller.relate)
  router.post('/:entityRef/bindings', requireInternalKey, controller.bind)
  router.post(
    '/:entityRef/bindings/:linkId/review',
    requireInternalKey,
    controller.reviewBinding
  )
  router.post('/:entityRef/links', requireInternalKey, controller.linkWork)
  return router
}
