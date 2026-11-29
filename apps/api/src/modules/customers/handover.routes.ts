import express, {
  type NextFunction,
  type Request,
  type Response,
  type Router,
} from 'express'

import type { CustomersRouterHelpers } from './kernel/host.js'
import { sendProjectsError, sendProjectsResult } from './kernel/result.js'
import type { HandoverActor, HandoverService } from './handover.service.js'
import { createRequireManageScope } from './route-auth.js'

const jsonBodyParser = express.json()

export interface HandoverController {
  getChecklist(req: Request, res: Response): Promise<void>
  initializeChecklist(req: Request, res: Response): Promise<void>
  createItem(req: Request, res: Response): Promise<void>
  updateItem(req: Request, res: Response): Promise<void>
  deleteItem(req: Request, res: Response): Promise<void>
}

function readHeader(req: Request, name: string): string | null {
  const value = req.header(name)
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function readParam(req: Request, key: string): string | null {
  const raw = req.params[key]
  const single = Array.isArray(raw) ? raw[0] : raw
  if (typeof single !== 'string') return null
  const trimmed = single.trim()
  return trimmed.length > 0 ? trimmed : null
}

function readLocalsString(
  res: Response,
  scopeKey: 'session' | 'projectsAuth',
  propKey: 'organizationId' | 'userId'
): string | null {
  const locals = res.locals as Record<string, unknown> | undefined
  if (!locals || typeof locals !== 'object') return null
  const entry = locals[scopeKey]
  if (!entry || typeof entry !== 'object') return null
  const value = (entry as Record<string, unknown>)[propKey]
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function resolveOrganizationId(req: Request, res: Response): string | null {
  return (
    readParam(req, 'organizationId') ??
    readLocalsString(res, 'session', 'organizationId') ??
    readLocalsString(res, 'projectsAuth', 'organizationId') ??
    readHeader(req, 'x-organization-id') ??
    readHeader(req, 'x-876-organization-id')
  )
}

function extractHandoverActor(
  req: Request,
  res: Response
): { ok: true; actor: HandoverActor } | { ok: false } {
  const authenticatedUserId =
    readLocalsString(res, 'session', 'userId') ??
    readLocalsString(res, 'projectsAuth', 'userId')

  const headerUserId =
    readHeader(req, 'x-actor-user-id') ??
    readHeader(req, 'x-876-actor-user-id') ??
    readHeader(req, 'x-user-id')

  if (
    authenticatedUserId !== null &&
    headerUserId !== null &&
    authenticatedUserId !== headerUserId
  ) {
    return { ok: false }
  }

  return {
    ok: true,
    actor: {
      userId: authenticatedUserId ?? headerUserId ?? null,
    },
  }
}

function parseJsonBody(req: Request, res: Response, next: NextFunction): void {
  const validateParsedBody = () => {
    if (
      req.body !== undefined &&
      (req.body === null ||
        typeof req.body !== 'object' ||
        Array.isArray(req.body))
    ) {
      sendProjectsError(res, 'projects/invalid-request', {
        description: 'Request body must be a JSON object.',
      })
      return
    }
    next()
  }

  if (req.body !== undefined) {
    validateParsedBody()
    return
  }

  jsonBodyParser(req, res, (err) => {
    if (err) {
      sendProjectsError(res, 'projects/invalid-request', {
        description: 'Malformed JSON request body.',
      })
      return
    }
    validateParsedBody()
  })
}

function wrapAsync(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next)
  }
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

export function createHandoverController(
  service: HandoverService
): HandoverController {
  return {
    async getChecklist(req, res) {
      const organizationId = requireOrganizationId(req, res)
      if (!organizationId) return

      const engagementId = readParam(req, 'engagementId')
      if (!engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'engagementId',
          description: 'Missing engagementId parameter.',
        })
        return
      }

      const result = await service.getChecklist(organizationId, engagementId)
      sendProjectsResult(res, result)
    },

    async initializeChecklist(req, res) {
      const organizationId = requireOrganizationId(req, res)
      if (!organizationId) return

      const engagementId = readParam(req, 'engagementId')
      if (!engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'engagementId',
          description: 'Missing engagementId parameter.',
        })
        return
      }

      const result = await service.initializeChecklist(
        organizationId,
        engagementId,
        req.body
      )
      sendProjectsResult(res, result)
    },

    async createItem(req, res) {
      const organizationId = requireOrganizationId(req, res)
      if (!organizationId) return

      const engagementId = readParam(req, 'engagementId')
      if (!engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'engagementId',
          description: 'Missing engagementId parameter.',
        })
        return
      }

      const actorRes = extractHandoverActor(req, res)
      if (!actorRes.ok) {
        sendProjectsError(res, 'projects/forbidden', {
          param: 'userId',
          description: 'Actor header does not match authenticated user.',
        })
        return
      }

      let payload: unknown = req.body ?? {}
      if (
        payload !== null &&
        typeof payload === 'object' &&
        !Array.isArray(payload) &&
        'engagementId' in payload
      ) {
        const rawBody = payload as Record<string, unknown>
        if (
          typeof rawBody.engagementId !== 'string' ||
          rawBody.engagementId.trim() !== engagementId
        ) {
          sendProjectsError(res, 'projects/invalid-request', {
            param: 'engagementId',
            description:
              'engagementId in request body must match engagementId URL parameter.',
          })
          return
        }
        const { engagementId: _omitted, ...rest } = rawBody
        payload = rest
      }

      const result = await service.createItem(
        organizationId,
        engagementId,
        payload,
        actorRes.actor
      )
      sendProjectsResult(res, result, 201)
    },

    async updateItem(req, res) {
      const organizationId = requireOrganizationId(req, res)
      if (!organizationId) return

      const itemId = readParam(req, 'itemId')
      if (!itemId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'itemId',
          description: 'Missing itemId parameter.',
        })
        return
      }

      const actorRes = extractHandoverActor(req, res)
      if (!actorRes.ok) {
        sendProjectsError(res, 'projects/forbidden', {
          param: 'userId',
          description: 'Actor header does not match authenticated user.',
        })
        return
      }

      const result = await service.updateItem(
        organizationId,
        itemId,
        req.body ?? {},
        actorRes.actor
      )
      sendProjectsResult(res, result)
    },

    async deleteItem(req, res) {
      const organizationId = requireOrganizationId(req, res)
      if (!organizationId) return

      const itemId = readParam(req, 'itemId')
      if (!itemId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'itemId',
          description: 'Missing itemId parameter.',
        })
        return
      }

      const result = await service.deleteItem(organizationId, itemId)
      sendProjectsResult(res, result)
    },
  }
}

export function mountHandoverRoutes(
  router: Router,
  helpers: CustomersRouterHelpers,
  service: HandoverService
): Router {
  const controller = createHandoverController(service)
  const read = createRequireManageScope(helpers.authorizeProjectsScope, 'read')
  const write = createRequireManageScope(helpers.authorizeProjectsScope, 'write')
  const gate = helpers.requireModules('customers')

  router.get(
    '/engagements/:engagementId/handover',
    read,
    gate,
    wrapAsync((req, res) => controller.getChecklist(req, res))
  )

  router.post(
    '/engagements/:engagementId/handover/initialize',
    write,
    gate,
    parseJsonBody,
    wrapAsync((req, res) => controller.initializeChecklist(req, res))
  )

  router.post(
    '/engagements/:engagementId/handover/items',
    write,
    gate,
    parseJsonBody,
    wrapAsync((req, res) => controller.createItem(req, res))
  )

  router.patch(
    '/handover/items/:itemId',
    write,
    gate,
    parseJsonBody,
    wrapAsync((req, res) => controller.updateItem(req, res))
  )

  router.delete(
    '/handover/items/:itemId',
    write,
    gate,
    wrapAsync((req, res) => controller.deleteItem(req, res))
  )

  return router
}
