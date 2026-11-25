import type { NextFunction, Request, RequestHandler, Response } from 'express'

import { getError } from '../../http/errors.js'
import { toClientError } from '../../http/result.js'
import { actorFromRequest, resolveProjectScope } from './knowledge.actor.js'

/**
 * Route guard for `/projects/:projectId/...` routes: a private project is read
 * only by its members, a viewer cannot write, and a hidden project is "not
 * found", never "locked". Runs after the authentication guard, so the actor is
 * the server-verified one (a worker credential limited to one project, a
 * verified person, or a service with no person behind it).
 */
export function requireProjectAccess(
  access: 'read' | 'write',
  /**
   * For a route with no `:projectId`: finds the project from the record the
   * route names. Without it, such a route is refused.
   */
  projectIdFor?: (
    req: Request,
    organizationId: string
  ) => Promise<string | null>
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const params = req.params as {
        organizationId?: string
        projectId?: string
      }
      const { organizationId } = params
      const projectId =
        params.projectId ??
        (organizationId && projectIdFor
          ? await projectIdFor(req, organizationId)
          : null)
      // Fail closed: a project that cannot be resolved is never "no check".
      if (!organizationId || !projectId) {
        const missing = getError('projects/project-not-found')
        return res.status(missing.httpStatus).json({
          data: null,
          error: toClientError(missing),
        })
      }
      const resolved = await resolveProjectScope(
        organizationId,
        projectId,
        actorFromRequest(req, res),
        access
      )
      if (resolved.error)
        return res.status(resolved.error.httpStatus).json({
          data: null,
          error: toClientError(resolved.error),
        })
      next()
    } catch (error) {
      next(error)
    }
  }
}

/** Reads need read access; every other method needs write access. */
export const requireProjectAccessByMethod: RequestHandler = (req, res, next) =>
  requireProjectAccess(
    req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write'
  )(req, res, next)

/** Same as `requireProjectAccess`, for a route that names a record, not a project. */
export const requireProjectAccessVia =
  (
    projectIdFor: (
      req: Request,
      organizationId: string
    ) => Promise<string | null>
  ): RequestHandler =>
  (req, res, next) =>
    requireProjectAccess(
      req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write',
      projectIdFor
    )(req, res, next)
