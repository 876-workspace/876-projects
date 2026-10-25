import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './templates.controller.js'

export function createTemplatesRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/project-templates',
    [requireInternalKey, requireModules('projects')],
    controller.list
  )
  router.post(
    '/project-templates',
    [requireInternalKey, requireModules('projects')],
    controller.create
  )
  router.get(
    '/project-templates/:templateId',
    [requireInternalKey, requireModules('projects')],
    controller.retrieve
  )
  router.patch(
    '/project-templates/:templateId',
    [requireInternalKey, requireModules('projects')],
    controller.update
  )
  router.delete(
    '/project-templates/:templateId',
    [requireInternalKey, requireModules('projects')],
    controller.remove
  )
  router.get(
    '/project-templates/:templateId/versions',
    [requireInternalKey, requireModules('projects')],
    controller.listVersions
  )
  router.post(
    '/project-templates/:templateId/preview',
    [requireInternalKey, requireModules('projects')],
    controller.preview
  )
  router.post(
    '/project-templates/:templateId/instantiate',
    [requireInternalKey, requireModules('projects')],
    controller.instantiate
  )
  router.post(
    '/projects/:projectId/save-as-template',
    [requireInternalKey, requireModules('projects')],
    controller.saveAsTemplate
  )
  router.post(
    '/projects/:projectId/clone',
    [requireInternalKey, requireModules('projects')],
    controller.clone
  )

  return router
}
