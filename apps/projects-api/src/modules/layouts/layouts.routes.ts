import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './layouts.controller.js'

export function createLayoutsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/layouts/resolve',
    [requireInternalKey, requireModules('projects')],
    controller.resolve
  )
  router.get(
    '/layouts',
    [requireInternalKey, requireModules('projects')],
    controller.list
  )
  router.post(
    '/layouts',
    [requireInternalKey, requireModules('projects')],
    controller.create
  )
  router.get(
    '/layouts/:id',
    [requireInternalKey, requireModules('projects')],
    controller.retrieve
  )
  router.patch(
    '/layouts/:id',
    [requireInternalKey, requireModules('projects')],
    controller.update
  )
  router.delete(
    '/layouts/:id',
    [requireInternalKey, requireModules('projects')],
    controller.remove
  )
  router.post(
    '/layouts/:id/make-default',
    [requireInternalKey, requireModules('projects')],
    controller.makeDefault
  )

  return router
}
