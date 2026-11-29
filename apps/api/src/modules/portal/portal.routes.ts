import { Router, type RequestHandler } from 'express'

import { requirePortalGrant } from './portal-auth.js'
import * as controller from './portal.controller.js'

export function createPortalRouter(
  guards: RequestHandler[] = [requirePortalGrant]
): Router {
  const router = Router({ mergeParams: true })

  router.use(...guards)

  router.get('/issues', controller.listIssues)
  router.get('/issues/:issueRef', controller.retrieveIssue)
  router.get('/issues/:issueRef/comments', controller.listIssueComments)
  router.post('/issues/:issueRef/comments', controller.createIssueComment)
  router.get('/goals', controller.listGoals)
  router.get('/goals/:goalId', controller.retrieveGoal)
  router.get('/goals/:goalId/comments', controller.listGoalComments)
  router.post('/goals/:goalId/comments', controller.createGoalComment)
  router.get('/discussions', controller.listDiscussions)
  router.get('/discussions/:discussionId', controller.retrieveDiscussion)
  router.post(
    '/discussions/:discussionId/posts',
    controller.createDiscussionPost
  )
  router.get('/attachments', controller.listAttachments)
  router.get('/activity', controller.listActivity)
  router.get('/time-by-goal', controller.getTimeByGoal)
  router.get('/invoices', controller.listInvoices)

  return router
}
