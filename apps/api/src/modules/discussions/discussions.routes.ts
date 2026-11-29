import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { requireProjectAccessByMethod } from '../software/project-access.js'
import * as controller from './discussions.controller.js'

export function createDiscussionsRouter(): Router {
  const router = Router({ mergeParams: true })
  const guard = [
    requireInternalKey,
    requireModules('projects'),
    requireProjectAccessByMethod,
  ]
  router.put('/:discussionId/issues/:issueRef', guard, controller.setIssueLink)
  router.delete(
    '/:discussionId/issues/:issueRef',
    guard,
    controller.setIssueLink
  )

  router.get('/', guard, controller.listDiscussions)
  router.post('/', guard, controller.createDiscussion)
  router.get('/:discussionId', guard, controller.retrieveDiscussion)
  router.patch('/:discussionId', guard, controller.updateDiscussion)
  router.delete('/:discussionId', guard, controller.removeDiscussion)
  router.patch(
    '/:discussionId/client-visibility',
    guard,
    controller.setVisibility
  )
  router.get('/:discussionId/posts', guard, controller.listPosts)
  router.post('/:discussionId/posts', guard, controller.createPost)
  router.patch('/:discussionId/posts/:postId', guard, controller.updatePost)
  router.delete('/:discussionId/posts/:postId', guard, controller.removePost)

  return router
}
