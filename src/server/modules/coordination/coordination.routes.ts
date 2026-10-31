import { Router } from 'express'

import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as controller from './coordination.controller.js'

const view = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'projects.view',
})
const edit = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'projects.edit',
})

/** Mounted at /projects/:projectId/updates. */
export function createStatusUpdatesRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get('/', view, controller.listUpdates)
  router.post('/', edit, controller.createUpdate)
  router.get('/:updateId', view, controller.retrieveUpdate)
  router.patch('/:updateId', edit, controller.editUpdate)
  router.post('/:updateId/publish', edit, controller.publishUpdate)
  router.delete('/:updateId', edit, controller.removeUpdate)
  router.get('/:updateId/comments', view, controller.listComments)
  router.post('/:updateId/comments', edit, controller.createComment)
  router.delete(
    '/:updateId/comments/:commentId',
    edit,
    controller.removeComment
  )
  return router
}

/** Mounted at /projects/:projectId/resources. */
export function createResourcePinsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get('/', view, controller.listResources)
  router.post('/', edit, controller.createResource)
  router.patch('/:pinId', edit, controller.updateResource)
  router.delete('/:pinId', edit, controller.removeResource)
  return router
}

/**
 * Mounted at /views. Reads and personal writes need only `projects.view`; the
 * service requires `projects.edit` to share a view or change someone else's.
 */
export function createSavedViewsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get('/', view, controller.listViews)
  router.post('/', view, controller.createView)
  router.get('/:viewId', view, controller.retrieveView)
  router.patch('/:viewId', view, controller.updateView)
  router.delete('/:viewId', view, controller.removeView)
  return router
}
