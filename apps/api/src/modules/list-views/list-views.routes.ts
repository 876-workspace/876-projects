import { Router } from 'express'

import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import * as controller from './list-views.controller.js'

/**
 * Mounted at /list-views. Reading and personal writes need `projects.view`;
 * the service checks who may change each view.
 */
export function createListViewsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.use(
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    attachOrganizationProjectScope()
  )
  router.get('/', controller.list)
  router.post('/', controller.create)
  router.get('/options', controller.options)
  router.get('/:viewId', controller.retrieve)
  router.patch('/:viewId', controller.update)
  router.post('/:viewId/duplicate', controller.duplicate)
  router.delete('/:viewId', controller.remove)
  return router
}
