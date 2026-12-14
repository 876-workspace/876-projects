import { Router, type RequestHandler } from 'express'

import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { requireProjectAccessByMethod } from '../software/project-access.js'
import * as controller from './coordination.controller.js'

const view = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'projects.view',
})
const edit = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'projects.edit',
})

function projectGuard(type: 'project' | 'initiative'): RequestHandler[] {
  return type === 'project' ? [requireProjectAccessByMethod] : []
}

/**
 * Marks the subject type for the shared controllers. An Initiative router is
 * mounted with the same `:projectId` segment name; it then carries the
 * Initiative id or slug.
 */
function subjectType(type: 'project' | 'initiative'): RequestHandler {
  return (_req, res, next) => {
    res.locals.coordinationSubjectType = type
    next()
  }
}

/** Mounted at /projects/:projectId/updates or /initiatives/:projectId/updates. */
export function createStatusUpdatesRouter(
  type: 'project' | 'initiative' = 'project'
): Router {
  const router = Router({ mergeParams: true })
  const access = projectGuard(type)
  router.use(subjectType(type))
  router.get('/', view, ...access, controller.listUpdates)
  router.post('/', edit, ...access, controller.createUpdate)
  router.get('/draft-context', view, ...access, controller.getDraftContext)
  router.get('/change-preview', edit, ...access, controller.previewUpdateChanges)
  router.get('/:updateId', view, ...access, controller.retrieveUpdate)
  router.patch('/:updateId', edit, ...access, controller.editUpdate)
  router.post('/:updateId/publish', edit, ...access, controller.publishUpdate)
  router.delete('/:updateId', edit, ...access, controller.removeUpdate)
  router.get('/:updateId/comments', view, ...access, controller.listComments)
  router.post('/:updateId/comments', edit, ...access, controller.createComment)
  router.delete(
    '/:updateId/comments/:commentId',
    edit,
    ...access,
    controller.removeComment
  )
  return router
}

/** Mounted at /projects/:projectId/resources or /initiatives/:projectId/resources. */
export function createResourcePinsRouter(
  type: 'project' | 'initiative' = 'project'
): Router {
  const router = Router({ mergeParams: true })
  const access = projectGuard(type)
  router.use(subjectType(type))
  router.get('/', view, ...access, controller.listResources)
  router.post('/', edit, ...access, controller.createResource)
  router.patch('/:pinId', edit, ...access, controller.updateResource)
  router.delete('/:pinId', edit, ...access, controller.removeResource)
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
