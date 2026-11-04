import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './discussions.controller.js'

export function createDiscussionsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.put(
    '/:discussionId/issues/:issueRef',
    [requireInternalKey, requireModules('projects')],
    controller.setIssueLink
  )
  router.delete(
    '/:discussionId/issues/:issueRef',
    [requireInternalKey, requireModules('projects')],
    controller.setIssueLink
  )

  router.get(
    '/',
    [requireInternalKey, requireModules('projects')],
    controller.listDiscussions
  )
  router.post(
    '/',
    [requireInternalKey, requireModules('projects')],
    controller.createDiscussion
  )
  router.get(
    '/:discussionId',
    [requireInternalKey, requireModules('projects')],
    controller.retrieveDiscussion
  )
  router.patch(
    '/:discussionId',
    [requireInternalKey, requireModules('projects')],
    controller.updateDiscussion
  )
  router.delete(
    '/:discussionId',
    [requireInternalKey, requireModules('projects')],
    controller.removeDiscussion
  )
  router.patch(
    '/:discussionId/client-visibility',
    [requireInternalKey, requireModules('projects')],
    controller.setVisibility
  )
  router.get(
    '/:discussionId/posts',
    [requireInternalKey, requireModules('projects')],
    controller.listPosts
  )
  router.post(
    '/:discussionId/posts',
    [requireInternalKey, requireModules('projects')],
    controller.createPost
  )
  router.patch(
    '/:discussionId/posts/:postId',
    [requireInternalKey, requireModules('projects')],
    controller.updatePost
  )
  router.delete(
    '/:discussionId/posts/:postId',
    [requireInternalKey, requireModules('projects')],
    controller.removePost
  )

  return router
}
