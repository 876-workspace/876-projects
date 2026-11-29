import type { Request, RequestHandler, Response } from 'express'

import type { CustomersRouterHelpers } from './kernel/host.js'
import { sendProjectsError } from './kernel/result.js'

function readRoleFromLocals(res: Response): string | null {
  const locals = res.locals as Record<string, unknown> | undefined
  if (!locals || typeof locals !== 'object') {
    return null
  }
  const session = locals.session
  if (session && typeof session === 'object') {
    const role = (session as Record<string, unknown>).role
    if (typeof role === 'string' && role.trim().length > 0) {
      return role.trim()
    }
  }
  const projectsAuth = locals.projectsAuth
  if (projectsAuth && typeof projectsAuth === 'object') {
    const role = (projectsAuth as Record<string, unknown>).role
    if (typeof role === 'string' && role.trim().length > 0) {
      return role.trim()
    }
  }
  return null
}

function isForbiddenScopeReason(reason: string): boolean {
  const normalized = reason.toLowerCase()
  return (
    normalized === 'forbidden' ||
    normalized === 'insufficient_scope' ||
    normalized === 'scope_denied' ||
    normalized.includes('scope')
  )
}

/**
 * Shared `projects.platform.manage` route guard for Customers routers.
 *
 * Rejects `operator-read` roles on write endpoints even when tests or upstream
 * middleware populate `res.locals` before calling `authorizeProjectsScope`.
 */
export function createRequireManageScope(
  authorizeProjectsScope: CustomersRouterHelpers['authorizeProjectsScope'],
  mode: 'read' | 'write'
): RequestHandler {
  return async (req: Request, res: Response, next) => {
    try {
      const role = readRoleFromLocals(res)
      if (mode === 'write' && role && role.toLowerCase() === 'operator-read') {
        sendProjectsError(res, 'projects/forbidden', {
          description: 'Read-only role cannot perform write operations.',
        })
        return
      }

      const locals = res.locals as { projectsAuth?: { role?: unknown } } | undefined
      if (locals?.projectsAuth?.role === 'worker') {
        next()
        return
      }

      const decision = await authorizeProjectsScope(
        req,
        'projects.platform.manage'
      )
      if (!decision.ok) {
        sendProjectsError(
          res,
          isForbiddenScopeReason(decision.reason)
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
}
