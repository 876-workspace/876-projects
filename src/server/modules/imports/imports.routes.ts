import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './imports.controller.js'

export function createImportsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.post(
    '/',
    [requireInternalKey, requireModules('projects')],
    controller.createJob
  )
  router.get(
    '/',
    [requireInternalKey, requireModules('projects')],
    controller.listJobs
  )
  router.get(
    '/:id',
    [requireInternalKey, requireModules('projects')],
    controller.retrieveJob
  )
  router.get(
    '/:id/rows',
    [requireInternalKey, requireModules('projects')],
    controller.listJobRows
  )
  router.post(
    '/:id/commit',
    [requireInternalKey, requireModules('projects')],
    controller.commitJob
  )

  return router
}
