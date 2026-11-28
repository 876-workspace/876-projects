import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  type Router,
} from 'express'
import type { z } from 'zod'

import type { CustomersRouterHelpers } from './kernel/host.js'
import { sendProjectsError, sendProjectsResult } from './kernel/result.js'
import { runEstimateSchema, runTriageSchema } from './triage.schemas.js'
import {
  createTriageService,
  type TriageService,
  type TriageServiceDeps,
} from './triage.service.js'

interface AuthLocals {
  organizationId?: unknown
  role?: unknown
}

export interface TriageController {
  getTriageContext: RequestHandler
  runTriageAssessment: RequestHandler
  getEstimatorContext: RequestHandler
  runChangeOrderEstimate: RequestHandler
}

function readHeader(req: Request, name: string): string | null {
  const value = req.header(name)
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function readParam(req: Request, key: string): string | null {
  const raw = req.params[key]
  const single = Array.isArray(raw) ? raw[0] : raw
  if (typeof single !== 'string') {
    return null
  }
  const trimmed = single.trim()
  return trimmed.length > 0 ? trimmed : null
}

function readLocalsEntry(
  res: Response,
  key: 'session' | 'projectsAuth'
): AuthLocals | null {
  if (!res.locals || typeof res.locals !== 'object') {
    return null
  }
  const candidate = res.locals[key] as unknown
  if (!candidate || typeof candidate !== 'object') {
    return null
  }
  return candidate as AuthLocals
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function resolveOrganizationId(req: Request, res: Response): string | null {
  const paramOrg = readParam(req, 'organizationId')
  if (paramOrg) {
    return paramOrg
  }
  const session = readLocalsEntry(res, 'session')
  const sessionOrg = session ? readNonEmptyString(session.organizationId) : null
  if (sessionOrg) {
    return sessionOrg
  }
  const auth = readLocalsEntry(res, 'projectsAuth')
  const authOrg = auth ? readNonEmptyString(auth.organizationId) : null
  if (authOrg) {
    return authOrg
  }
  return (
    readHeader(req, 'x-organization-id') ??
    readHeader(req, 'x-876-organization-id')
  )
}

function requireOrganizationId(req: Request, res: Response): string | null {
  const organizationId = resolveOrganizationId(req, res)
  if (!organizationId) {
    sendProjectsError(res, 'projects/invalid-request', {
      param: 'organizationId',
      description: 'Missing organization context.',
    })
    return null
  }
  return organizationId
}

function resolveActorRole(res: Response): string | null {
  const session = readLocalsEntry(res, 'session')
  const sessionRole = session ? readNonEmptyString(session.role) : null
  if (sessionRole) {
    return sessionRole
  }
  const auth = readLocalsEntry(res, 'projectsAuth')
  return auth ? readNonEmptyString(auth.role) : null
}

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

function wrapAsync(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    void handler(req, res, next).catch(next)
  }
}

function createRequireManageScope(
  authorizeProjectsScope: CustomersRouterHelpers['authorizeProjectsScope'],
  mode: 'read' | 'write'
): RequestHandler {
  return async (req, res, next) => {
    try {
      const role = resolveActorRole(res)
      if (mode === 'write' && role && role.toLowerCase() === 'operator-read') {
        sendProjectsError(res, 'projects/forbidden', {
          description: 'Read-only role cannot perform write operations.',
        })
        return
      }

      const auth = readLocalsEntry(res, 'projectsAuth')
      if (auth && auth.role === 'worker') {
        next()
        return
      }

      const decision = await authorizeProjectsScope(
        req,
        'projects.platform.manage'
      )
      if (!decision.ok) {
        const reason = decision.reason.toLowerCase()
        const isForbidden =
          reason === 'forbidden' ||
          reason === 'insufficient_scope' ||
          reason === 'scope_denied' ||
          reason.includes('scope')
        sendProjectsError(
          res,
          isForbidden ? 'projects/forbidden' : 'projects/unauthorized'
        )
        return
      }
      next()
    } catch (error) {
      next(error)
    }
  }
}

export function createTriageController(
  service: TriageService
): TriageController {
  return {
    getTriageContext: wrapAsync(async (req, res) => {
      const organizationId = requireOrganizationId(req, res)
      if (!organizationId) {
        return
      }
      const requestId = readParam(req, 'requestId')
      if (!requestId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'requestId',
          description: 'Missing requestId parameter.',
        })
        return
      }

      const result = await service.getTriageContext(organizationId, requestId)
      sendProjectsResult(res, result, 200)
    }),

    runTriageAssessment: wrapAsync(async (req, res) => {
      const organizationId = requireOrganizationId(req, res)
      if (!organizationId) {
        return
      }
      const requestId = readParam(req, 'requestId')
      if (!requestId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'requestId',
          description: 'Missing requestId parameter.',
        })
        return
      }

      const body = parseInput(res, runTriageSchema, req.body ?? {})
      if (!body.ok) {
        return
      }

      const result = await service.runTriageAssessment(
        organizationId,
        requestId,
        body.data
      )
      sendProjectsResult(res, result, 200)
    }),

    getEstimatorContext: wrapAsync(async (req, res) => {
      const organizationId = requireOrganizationId(req, res)
      if (!organizationId) {
        return
      }
      const changeOrderId = readParam(req, 'changeOrderId')
      if (!changeOrderId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'changeOrderId',
          description: 'Missing changeOrderId parameter.',
        })
        return
      }

      const result = await service.getEstimatorContext(
        organizationId,
        changeOrderId
      )
      sendProjectsResult(res, result, 200)
    }),

    runChangeOrderEstimate: wrapAsync(async (req, res) => {
      const organizationId = requireOrganizationId(req, res)
      if (!organizationId) {
        return
      }
      const changeOrderId = readParam(req, 'changeOrderId')
      if (!changeOrderId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'changeOrderId',
          description: 'Missing changeOrderId parameter.',
        })
        return
      }

      const body = parseInput(res, runEstimateSchema, req.body ?? {})
      if (!body.ok) {
        return
      }

      const result = await service.runChangeOrderEstimate(
        organizationId,
        changeOrderId,
        body.data
      )
      sendProjectsResult(res, result, 200)
    }),
  }
}

/**
 * Mounts Phase 03c client-request triage AI and change-order estimator AI routes
 * behind `requireScope` and `helpers.requireModules('customers')`.
 */
export function mountTriageRoutes(
  router: Router,
  helpers: CustomersRouterHelpers,
  service: TriageService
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
  const controller = createTriageController(service)
  const jsonParser = express.json()
  const parseJsonBody: RequestHandler = (req, res, next) => {
    if (req.body !== undefined) {
      next()
      return
    }
    jsonParser(req, res, next)
  }

  router.get(
    '/requests/:requestId/triage-context',
    requireReadScope,
    gate,
    controller.getTriageContext
  )

  router.post(
    '/requests/:requestId/triage',
    requireWriteScope,
    gate,
    parseJsonBody,
    controller.runTriageAssessment
  )

  router.get(
    '/change-orders/:changeOrderId/estimate-context',
    requireReadScope,
    gate,
    controller.getEstimatorContext
  )

  router.post(
    '/change-orders/:changeOrderId/estimate',
    requireWriteScope,
    gate,
    parseJsonBody,
    controller.runChangeOrderEstimate
  )

  return router
}

export function createTriageRouter(
  helpers: CustomersRouterHelpers,
  deps: TriageServiceDeps = {}
): Router {
  const router = helpers.createRouter()
  const service = createTriageService(deps)
  return mountTriageRoutes(router, helpers, service)
}
