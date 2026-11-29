import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  type Router,
} from 'express'

import type { PrismaClient } from '../../db/generated/prisma/client.js'
import { isAgentRequest } from '../../http/person-attestation.js'
import type {
  CustomersRouterMount,
  CustomersRouterHelpers,
} from './kernel/host.js'
import { sendProjectsError, sendProjectsResult } from './kernel/result.js'
import type { CustomersBilling } from './billing.js'
import {
  createContactPortalService,
  type ContactContext,
  type ContactPortalService,
} from './contact-portal.service.js'
import {
  createContactSessionService,
  type ContactSessionService,
  type CustomersContactMailer,
} from './contact-session.service.js'
import { createClientRequestsService } from './requests.service.js'

export const CONTACT_SESSION_HEADER = 'x-contact-session'

export type CustomersPortalDependencies = {
  billing: CustomersBilling
  prisma?: PrismaClient
  mailer?: CustomersContactMailer
}

function contextOf(res: Response): ContactContext {
  return res.locals.contact as ContactContext
}

/**
 * D08: agents and internal credentials can never act as a client. Portal
 * mutations refuse any caller marked as an agent or worker.
 */
function rejectAutomatedCaller(): RequestHandler {
  return (req, res, next) => {
    const locals = res.locals as {
      projectsAuth?: { role?: unknown }
    }
    if (isAgentRequest(req, res) || locals.projectsAuth?.role === 'worker') {
      sendProjectsError(res, 'projects/customers-portal-forbidden', {
        description: 'Only the client contact can do this.',
      })
      return
    }
    next()
  }
}

export function mountContactPortalRoutes(
  router: Router,
  helpers: CustomersRouterHelpers,
  sessions: ContactSessionService,
  portal: ContactPortalService
): Router {
  const serviceCredential: RequestHandler = async (req, res, next) => {
    try {
      const decision = await helpers.authorizeProjectsScope(
        req,
        'projects.platform.manage'
      )
      if (!decision.ok) {
        sendProjectsError(
          res,
          decision.reason === 'forbidden'
            ? 'projects/forbidden'
            : 'projects/unauthorized'
        )
        return
      }
      next()
    } catch (error) {
      next(error)
    }
  }

  const requireSession: RequestHandler = async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const raw = req.header(CONTACT_SESSION_HEADER)?.trim() ?? ''
      const resolved = await sessions.resolveSession(
        String(req.params.organizationId ?? ''),
        raw
      )
      if (resolved.error !== null) {
        sendProjectsResult(res, resolved)
        return
      }
      res.locals.contact = {
        tenantId: resolved.data.tenantId,
        organizationId: resolved.data.organizationId,
        contactId: resolved.data.contactId,
        billingCustomerId: resolved.data.billingCustomerId,
      } satisfies ContactContext
      next()
    } catch (error) {
      next(error)
    }
  }

  const handle =
    (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
    async (req, res, next) => {
      try {
        await fn(req, res)
      } catch (error) {
        next(error)
      }
    }

  const gate = helpers.requireModules('customers')
  const engagementId = (req: Request) => String(req.params.engagementId)

  router.use(serviceCredential, gate)

  router.post(
    '/session/verify',
    handle(async (req, res) => {
      const token = typeof req.body?.token === 'string' ? req.body.token : ''
      sendProjectsResult(
        res,
        await sessions.verifyLoginLink(String(req.params.organizationId), token)
      )
    })
  )
  router.post(
    '/session/end',
    handle(async (req, res) => {
      await sessions.endSession(
        String(req.params.organizationId),
        req.header(CONTACT_SESSION_HEADER)?.trim() ?? ''
      )
      sendProjectsResult(res, { data: { ended: true }, error: null })
    })
  )

  router.use(requireSession)

  router.get(
    '/me',
    handle(async (_req, res) =>
      sendProjectsResult(res, await portal.me(contextOf(res)))
    )
  )
  router.get(
    '/engagements/:engagementId',
    handle(async (req, res) =>
      sendProjectsResult(
        res,
        await portal.getEngagement(contextOf(res), engagementId(req))
      )
    )
  )
  router.get(
    '/engagements/:engagementId/baseline',
    handle(async (req, res) =>
      sendProjectsResult(
        res,
        await portal.getBaseline(contextOf(res), engagementId(req))
      )
    )
  )
  router.get(
    '/engagements/:engagementId/change-orders',
    handle(async (req, res) =>
      sendProjectsResult(
        res,
        await portal.listChangeOrders(contextOf(res), engagementId(req), {
          limit: Number(req.query.limit) || undefined,
          offset: Number(req.query.offset) || undefined,
        })
      )
    )
  )
  router.get(
    '/engagements/:engagementId/deliverables',
    handle(async (req, res) =>
      sendProjectsResult(
        res,
        await portal.listDeliverables(contextOf(res), engagementId(req))
      )
    )
  )
  // Phase 07 addition: portal changelog
  router.get(
    '/engagements/:engagementId/changelog',
    handle(async (req, res) =>
      sendProjectsResult(
        res,
        await portal.getChangelog(contextOf(res), engagementId(req), req.query)
      )
    )
  )
  router.get(
    '/engagements/:engagementId/requests',
    handle(async (req, res) =>
      sendProjectsResult(
        res,
        await portal.listRequests(contextOf(res), engagementId(req))
      )
    )
  )
  router.post(
    '/engagements/:engagementId/requests',
    rejectAutomatedCaller(),
    handle(async (req, res) =>
      sendProjectsResult(
        res,
        await portal.submitRequest(
          contextOf(res),
          engagementId(req),
          req.body ?? {}
        ),
        201
      )
    )
  )
  router.get(
    '/engagements/:engagementId/documents',
    handle(async (req, res) =>
      sendProjectsResult(
        res,
        await portal.listDocuments(contextOf(res), engagementId(req))
      )
    )
  )
  router.get(
    '/engagements/:engagementId/invoices',
    handle(async (req, res) =>
      sendProjectsResult(
        res,
        await portal.listInvoices(contextOf(res), engagementId(req))
      )
    )
  )
  router.post(
    '/approvals/:approvalId/decide',
    rejectAutomatedCaller(),
    handle(async (req, res) =>
      sendProjectsResult(
        res,
        await portal.decideApproval(
          contextOf(res),
          String(req.params.approvalId),
          req.body ?? {}
        )
      )
    )
  )
  return router
}

/**
 * Public Customers portal router (`publicRouters` slot, mounted at
 * `/portal/organizations/:organizationId/x/customers`). The host service
 * credential authenticates the caller; the contact session header
 * authenticates the contact. Every route re-resolves ContactAccess.
 */
export function createCustomersPortalApiRouter(
  deps: CustomersPortalDependencies
): CustomersRouterMount {
  return {
    module: 'customers',
    create(helpers) {
      const router = helpers.createRouter()
      router.use(express.json({ limit: '64kb' }))
      const sessions = createContactSessionService({
        billing: deps.billing,
        prisma: deps.prisma,
        mailer: deps.mailer,
      })
      const portal = createContactPortalService({
        billing: deps.billing,
        prisma: deps.prisma,
        requests: createClientRequestsService({
          billing: deps.billing,
          prisma: deps.prisma,
        }),
      })
      return mountContactPortalRoutes(router, helpers, sessions, portal)
    },
  }
}
