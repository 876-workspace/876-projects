import { Router, type Request, type Response } from 'express'
import { z } from 'zod'

import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { sendProjectsResult } from '../../http/result.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import {
  READABLE_DOCS_PROJECT_IDS,
  docsTeamAuthorization,
  organizationDocsTeamAuthorization,
} from '../docs/docs-team-authorization.js'
import { routeResourceList } from '../list-views/resource-list.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import { reviewList } from './review-view.js'
import { actorFromRequest } from '../software/knowledge.actor.js'
import {
  notifyDailyReviewForOrganization,
  sweepDailyReviewInbox,
} from './daily-review.inbox.js'
import {
  deferDailyReviewQuestion,
  getDailyReview,
} from './daily-review.service.js'

const orgParams = z.strictObject({
  organizationId: z.string().trim().min(1),
})
const projectParams = orgParams.extend({
  projectId: z.string().trim().min(1),
})
const deferParams = orgParams.extend({
  statementId: z.string().trim().min(1),
})
const reviewQuery = z.strictObject({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  project: z.string().trim().min(1).max(200).optional(),
  unread_window_days: z.coerce.number().int().min(1).max(400).optional(),
})
const deferBody = z.strictObject({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
})
const notifyBody = z.strictObject({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  project: z.string().trim().min(1).max(200).optional(),
  userIds: z.array(z.string().trim().min(1).max(200)).max(200).optional(),
  includeEmpty: z.boolean().optional(),
})

/** Organization-wide Daily Review routes, mounted under `/v1/organizations/:organizationId`. */
export function createDailyReviewRouter(): Router {
  const router = Router({ mergeParams: true })
  const readGuard = [
    requireInternalKeyOrSession({
      module: 'documentation',
      anyPermission: ['projects.view', 'docs.maintain'],
    }),
    organizationDocsTeamAuthorization(),
  ]
  const writeGuard = [
    requireInternalKeyOrSession({
      module: 'documentation',
      permission: 'docs.maintain',
    }),
    organizationDocsTeamAuthorization(),
  ]

  routeResourceList(
    router,
    '/behaviour-changes',
    [
      requireInternalKeyOrSession({
        module: 'documentation',
        permission: 'projects.view',
      }),
      attachOrganizationProjectScope(),
    ],
    reviewList
  )

  const actorWithScope = (req: Request, res: Response) => {
    const readable = (res.locals as Record<string, unknown>)[
      READABLE_DOCS_PROJECT_IDS
    ]
    const readableSet =
      readable instanceof Set ? (readable as Set<string>) : null
    return actorFromRequest(req, res, readableSet)
  }

  router.get('/daily-review', readGuard, async (req: Request, res: Response) => {
    const params = orgParams.parse(req.params)
    const query = reviewQuery.parse(req.query)
    return sendProjectsResult(
      res,
      await getDailyReview(actorWithScope(req, res), params.organizationId, {
        date: query.date,
        project: query.project,
        unreadWindowDays: query.unread_window_days,
      })
    )
  })

  router.post(
    '/daily-review/questions/:statementId/defer',
    readGuard,
    async (req: Request, res: Response) => {
      const params = deferParams.parse(req.params)
      const body = deferBody.parse(req.body ?? {})
      return sendProjectsResult(
        res,
        await deferDailyReviewQuestion(
          actorWithScope(req, res),
          params.organizationId,
          params.statementId,
          body.date
        ),
        201
      )
    }
  )

  router.post(
    '/daily-review/notify',
    writeGuard,
    async (req: Request, res: Response) => {
      const params = orgParams.parse(req.params)
      const body = notifyBody.parse(req.body ?? {})
      return sendProjectsResult(
        res,
        await notifyDailyReviewForOrganization(
          params.organizationId,
          body,
          actorWithScope(req, res)
        ),
        201
      )
    }
  )

  router.get(
    '/projects/:projectId/daily-review',
    [
      requireInternalKeyOrSession({
        module: 'documentation',
        anyPermission: ['projects.view', 'docs.maintain'],
      }),
      docsTeamAuthorization(),
    ],
    async (req: Request, res: Response) => {
      const params = projectParams.parse(req.params)
      const query = reviewQuery.parse(req.query)
      return sendProjectsResult(
        res,
        await getDailyReview(actorFromRequest(req, res), params.organizationId, {
          date: query.date,
          project: params.projectId,
          unreadWindowDays: query.unread_window_days,
        })
      )
    }
  )

  return router
}

/** Scheduled daily inbox sweep, mounted under `/internal`. */
export function createDailyReviewInternalRouter(): Router {
  const router = Router()
  const handle = async (req: Request, res: Response) => {
    const date =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : undefined
    const result = await sweepDailyReviewInbox(date)
    return res.json({ data: result, error: null })
  }
  router.get('/daily-review/notify', requireInternalKeyOrCron, handle)
  router.post('/daily-review/notify', requireInternalKeyOrCron, handle)
  return router
}
