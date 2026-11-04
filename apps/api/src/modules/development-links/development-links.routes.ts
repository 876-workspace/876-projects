import { Router } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './development-links.controller.js'
export function createDevelopmentLinksRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/issues/:issueRef/development-links',
    [requireInternalKey, requireModules('issues')],
    controller.list
  )
  router.post(
    '/issues/:issueRef/development-links',
    [requireInternalKey, requireModules('issues')],
    controller.create
  )
  router.patch(
    '/development-links/:id',
    [requireInternalKey, requireModules('issues')],
    controller.update
  )
  router.delete(
    '/development-links/:id',
    [requireInternalKey, requireModules('issues')],
    controller.remove
  )
  return router
}
