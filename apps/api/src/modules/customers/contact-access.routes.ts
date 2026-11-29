import type { Request, RequestHandler, Response, Router } from 'express'

import {
  attachOrganizationProjectScope,
  getRequestProjectAccessScope,
  isPlainService,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import type { CustomersRouterHelpers } from './kernel/host.js'
import { getError } from './kernel/errors.js'
import { sendProjectsError, sendProjectsList, sendProjectsResult } from './kernel/result.js'
import { extractApprovalActor } from './approvals.routes.js'
import type { ContactAccessService } from './contact-access.service.js'
import { createRequireManageScope } from './route-auth.js'

function organizationId(req: Request): string {
  return String(req.params.organizationId ?? '')
}

/**
 * Internal ContactAccess management (invite, change capabilities, revoke,
 * resend sign-in link). Mounted under the Customers router, behind the
 * Customers module gate and `projects.platform.manage`.
 */
export function mountContactAccessRoutes(
  router: Router,
  helpers: CustomersRouterHelpers,
  service: ContactAccessService
): Router {
  const gate = helpers.requireModules('customers')
  const read = createRequireManageScope(helpers.authorizeProjectsScope, 'read')
  const write = createRequireManageScope(helpers.authorizeProjectsScope, 'write')

  const actorOf = (req: Request, res: Response) => {
    const { actor, errorCode } = extractApprovalActor(req, res)
    if (errorCode) {
      sendProjectsError(res, 'projects/forbidden', {
        description: 'Actor identity header does not match the authenticated session.',
      })
      return null
    }
    return {
      ...actor,
      async authorizeProject(projectId: string) {
        const projectActor = await resolveProjectActor(req, res)
        if (isPlainService(projectActor)) return null
        const { error } = await resolveProjectScope(
          organizationId(req),
          projectId,
          projectActor,
          'write'
        )
        if (!error) return null
        return error.httpStatus === 404
          ? getError('projects/customers-contact-access-not-found')
          : getError('projects/forbidden')
      },
    }
  }

  const handle =
    (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
    async (req, res, next) => {
      try {
        await fn(req, res)
      } catch (error) {
        if (!sendAccessFailure(res, error)) next(error)
      }
    }

  router.get(
    '/contact-access',
    read,
    gate,
    attachOrganizationProjectScope(),
    handle(async (req, res) => {
      const scope = getRequestProjectAccessScope(res)
      return sendProjectsList(
        res,
        await service.list(
          organizationId(req),
          req.query as never,
          scope && !scope.unrestricted ? [...scope.readableIds] : undefined
        ),
        req.originalUrl
      )
    })
  )
  router.post(
    '/contact-access',
    write,
    gate,
    handle(async (req, res) => {
      const actor = actorOf(req, res)
      if (!actor) return
      sendProjectsResult(
        res,
        await service.invite(organizationId(req), req.body ?? {}, actor),
        201
      )
    })
  )
  router.patch(
    '/contact-access/:accessId',
    write,
    gate,
    handle(async (req, res) => {
      const actor = actorOf(req, res)
      if (!actor) return
      sendProjectsResult(
        res,
        await service.update(
          organizationId(req),
          String(req.params.accessId),
          req.body ?? {},
          actor
        )
      )
    })
  )
  router.post(
    '/contact-access/:accessId/revoke',
    write,
    gate,
    handle(async (req, res) => {
      const actor = actorOf(req, res)
      if (!actor) return
      sendProjectsResult(
        res,
        await service.revoke(organizationId(req), String(req.params.accessId), actor)
      )
    })
  )
  router.post(
    '/contact-access/:accessId/send-link',
    write,
    gate,
    handle(async (req, res) => {
      const actor = actorOf(req, res)
      if (!actor) return
      sendProjectsResult(
        res,
        await service.sendLink(organizationId(req), String(req.params.accessId), actor)
      )
    })
  )
  return router
}
