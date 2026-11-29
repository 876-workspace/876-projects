import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  type Router,
} from 'express'
import type { z } from 'zod'

import type { CustomersRouterHelpers } from './kernel/host.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from './kernel/result.js'
import { createRequireManageScope } from './route-auth.js'
import {
  createChangeOrderQuoteSchema,
  createChangeOrderSchema,
  createScopeBaselineSchema,
  delegationCheckSchema,
  linkChangeOrderIssuesSchema,
  listChangeOrdersQuerySchema,
  listScopeBaselinesQuerySchema,
  promoteChangeOrderToBaselineSchema,
  transitionChangeOrderSchema,
  updateChangeOrderSchema,
  updateScopeBaselineSchema,
} from './baselines.schemas.js'
import {
  createBaselinesService,
  type BaselinesService,
  type BaselinesServiceDeps,
} from './baselines.service.js'

function parseInput<T extends z.ZodType>(
  res: Response,
  schema: T,
  payload: unknown
): { ok: true; data: z.infer<T> } | { ok: false } {
  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    sendProjectsError(res, 'projects/invalid-request', {
      ...(issue && issue.path.length > 0 ? { param: issue.path.join('.') } : {}),
      ...(issue && issue.message ? { description: issue.message } : {}),
      details: { issues: parsed.error.issues },
    })
    return { ok: false }
  }
  return { ok: true, data: parsed.data }
}

function paramValue(req: Request, name: string): string | null {
  const raw = req.params[name]
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

function wrapAsync(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next)
  }
}

export function createBaselinesController(service: BaselinesService) {
  return {
    listScopeBaselines: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const engagementId = paramValue(req, 'engagementId')
      if (!organizationId || !engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'engagementId',
        })
        return
      }
      const query = parseInput(res, listScopeBaselinesQuerySchema, req.query)
      if (!query.ok) return

      sendProjectsList(
        res,
        await service.listScopeBaselines(
          organizationId,
          engagementId,
          query.data
        ),
        req.originalUrl
      )
    }),

    createScopeBaseline: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const engagementId = paramValue(req, 'engagementId')
      if (!organizationId || !engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'engagementId',
        })
        return
      }
      const body = parseInput(res, createScopeBaselineSchema, req.body)
      if (!body.ok) return

      sendProjectsResult(
        res,
        await service.createScopeBaseline(
          organizationId,
          engagementId,
          body.data
        ),
        201
      )
    }),

    getScopeBaseline: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const baselineId = paramValue(req, 'baselineId')
      if (!organizationId || !baselineId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'baselineId',
        })
        return
      }
      sendProjectsResult(
        res,
        await service.getScopeBaseline(organizationId, baselineId),
        200
      )
    }),

    updateScopeBaseline: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const baselineId = paramValue(req, 'baselineId')
      if (!organizationId || !baselineId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'baselineId',
        })
        return
      }
      const body = parseInput(res, updateScopeBaselineSchema, req.body)
      if (!body.ok) return

      sendProjectsResult(
        res,
        await service.updateScopeBaseline(
          organizationId,
          baselineId,
          body.data
        ),
        200
      )
    }),

    listChangeOrders: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const engagementId = paramValue(req, 'engagementId') ?? undefined
      if (!organizationId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'organizationId',
        })
        return
      }
      const query = parseInput(res, listChangeOrdersQuerySchema, req.query)
      if (!query.ok) return

      sendProjectsList(
        res,
        await service.listChangeOrders(
          organizationId,
          query.data,
          engagementId
        ),
        req.originalUrl
      )
    }),

    createChangeOrder: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const engagementId = paramValue(req, 'engagementId')
      if (!organizationId || !engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'engagementId',
        })
        return
      }

      const rawBody = req.body
      if (
        rawBody !== null &&
        typeof rawBody === 'object' &&
        !Array.isArray(rawBody)
      ) {
        const bodyRecord = rawBody as Record<string, unknown>
        if (
          bodyRecord.engagementId !== undefined &&
          bodyRecord.engagementId !== engagementId
        ) {
          sendProjectsError(res, 'projects/invalid-request', {
            param: 'engagementId',
            description:
              'Body engagementId must match the route engagementId parameter.',
          })
          return
        }
      }

      const payload =
        rawBody !== null && typeof rawBody === 'object' && !Array.isArray(rawBody)
          ? { ...(rawBody as Record<string, unknown>), engagementId }
          : rawBody

      const body = parseInput(res, createChangeOrderSchema, payload)
      if (!body.ok) return

      sendProjectsResult(
        res,
        await service.createChangeOrder(organizationId, body.data),
        201
      )
    }),

    getChangeOrder: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const changeOrderId = paramValue(req, 'changeOrderId')
      if (!organizationId || !changeOrderId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'changeOrderId',
        })
        return
      }
      sendProjectsResult(
        res,
        await service.getChangeOrder(organizationId, changeOrderId),
        200
      )
    }),

    updateChangeOrder: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const changeOrderId = paramValue(req, 'changeOrderId')
      if (!organizationId || !changeOrderId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'changeOrderId',
        })
        return
      }
      const body = parseInput(res, updateChangeOrderSchema, req.body)
      if (!body.ok) return

      sendProjectsResult(
        res,
        await service.updateChangeOrder(
          organizationId,
          changeOrderId,
          body.data
        ),
        200
      )
    }),

    transitionChangeOrder: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const changeOrderId = paramValue(req, 'changeOrderId')
      if (!organizationId || !changeOrderId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'changeOrderId',
        })
        return
      }
      const body = parseInput(res, transitionChangeOrderSchema, req.body)
      if (!body.ok) return

      sendProjectsResult(
        res,
        await service.transitionChangeOrder(
          organizationId,
          changeOrderId,
          body.data
        ),
        200
      )
    }),

    linkChangeOrderIssues: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const changeOrderId = paramValue(req, 'changeOrderId')
      if (!organizationId || !changeOrderId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'changeOrderId',
        })
        return
      }
      const body = parseInput(res, linkChangeOrderIssuesSchema, req.body)
      if (!body.ok) return

      sendProjectsResult(
        res,
        await service.linkChangeOrderIssues(
          organizationId,
          changeOrderId,
          body.data
        ),
        200
      )
    }),

    createChangeOrderQuote: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const changeOrderId = paramValue(req, 'changeOrderId')
      if (!organizationId || !changeOrderId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'changeOrderId',
        })
        return
      }
      const body = parseInput(res, createChangeOrderQuoteSchema, req.body)
      if (!body.ok) return

      sendProjectsResult(
        res,
        await service.createChangeOrderQuote(
          organizationId,
          changeOrderId,
          body.data
        ),
        201
      )
    }),

    promoteChangeOrderToBaseline: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const changeOrderId = paramValue(req, 'changeOrderId')
      if (!organizationId || !changeOrderId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'changeOrderId',
        })
        return
      }
      const body = parseInput(
        res,
        promoteChangeOrderToBaselineSchema,
        req.body
      )
      if (!body.ok) return

      sendProjectsResult(
        res,
        await service.promoteChangeOrderToBaseline(
          organizationId,
          changeOrderId,
          body.data
        ),
        201
      )
    }),

    checkIssuesDelegation: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      if (!organizationId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'organizationId',
        })
        return
      }
      const body = parseInput(res, delegationCheckSchema, req.body)
      if (!body.ok) return

      sendProjectsResult(
        res,
        await service.checkIssuesDelegation(organizationId, body.data),
        200
      )
    }),

    checkIssueDelegation: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const issueId = paramValue(req, 'issueId')
      if (!organizationId || !issueId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'issueId',
        })
        return
      }
      sendProjectsResult(
        res,
        await service.checkIssueDelegation(organizationId, issueId),
        200
      )
    }),
  }
}

/**
 * Mounts Phase 03d ScopeBaseline, ChangeOrder, Billing quote, and delegation
 * gating endpoints onto a Cloud Customers extension router.
 */
export function mountBaselineAndChangeOrderRoutes(
  router: Router,
  helpers: CustomersRouterHelpers,
  service: BaselinesService
): Router {
  const gate = helpers.requireModules('customers')
  const requireReadScope = createRequireManageScope(
    helpers.authorizeProjectsScope,
    'read'
  )
  const requireWriteScope = createRequireManageScope(
    helpers.authorizeProjectsScope,
    'write'
  )
  const controller = createBaselinesController(service)
  const jsonBody = express.json()

  router.get(
    '/engagements/:engagementId/baselines',
    requireReadScope,
    gate,
    controller.listScopeBaselines
  )
  router.post(
    '/engagements/:engagementId/baselines',
    requireWriteScope,
    gate,
    jsonBody,
    controller.createScopeBaseline
  )
  router.get(
    '/baselines/:baselineId',
    requireReadScope,
    gate,
    controller.getScopeBaseline
  )
  router.patch(
    '/baselines/:baselineId',
    requireWriteScope,
    gate,
    jsonBody,
    controller.updateScopeBaseline
  )

  router.post(
    '/change-orders/delegation-check',
    requireWriteScope,
    gate,
    jsonBody,
    controller.checkIssuesDelegation
  )

  router.get(
    '/change-orders',
    requireReadScope,
    gate,
    controller.listChangeOrders
  )
  router.get(
    '/engagements/:engagementId/change-orders',
    requireReadScope,
    gate,
    controller.listChangeOrders
  )
  router.post(
    '/engagements/:engagementId/change-orders',
    requireWriteScope,
    gate,
    jsonBody,
    controller.createChangeOrder
  )
  router.get(
    '/change-orders/:changeOrderId',
    requireReadScope,
    gate,
    controller.getChangeOrder
  )
  router.patch(
    '/change-orders/:changeOrderId',
    requireWriteScope,
    gate,
    jsonBody,
    controller.updateChangeOrder
  )
  router.post(
    '/change-orders/:changeOrderId/transition',
    requireWriteScope,
    gate,
    jsonBody,
    controller.transitionChangeOrder
  )
  router.post(
    '/change-orders/:changeOrderId/issues',
    requireWriteScope,
    gate,
    jsonBody,
    controller.linkChangeOrderIssues
  )
  router.post(
    '/change-orders/:changeOrderId/quote',
    requireWriteScope,
    gate,
    jsonBody,
    controller.createChangeOrderQuote
  )
  router.post(
    '/change-orders/:changeOrderId/promote-baseline',
    requireWriteScope,
    gate,
    jsonBody,
    controller.promoteChangeOrderToBaseline
  )

  router.get(
    '/issues/:issueId/delegation-authorization',
    requireReadScope,
    gate,
    controller.checkIssueDelegation
  )

  return router
}

export function createBaselinesRouter(
  helpers: CustomersRouterHelpers,
  deps: BaselinesServiceDeps
): Router {
  const router = helpers.createRouter()
  const service = createBaselinesService(deps)
  return mountBaselineAndChangeOrderRoutes(router, helpers, service)
}
