import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './labels.controller.js'

export function createLabelsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/',
    [requireInternalKey, requireModules('issues')],
    controller.list
  )
  router.post(
    '/',
    [requireInternalKey, requireModules('issues')],
    controller.create
  )
  router.get(
    '/:labelId',
    [requireInternalKey, requireModules('issues')],
    controller.retrieve
  )
  router.patch(
    '/:labelId',
    [requireInternalKey, requireModules('issues')],
    controller.update
  )
  router.delete(
    '/:labelId',
    [requireInternalKey, requireModules('issues')],
    controller.remove
  )

  return router
}
