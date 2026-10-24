import { agentSessionActivity } from '../modules/agent-sessions/agent-session.activity.js'
import type { NextFunction, Request, RequestHandler, Response } from 'express'

import { resolveSessionAccess } from '../platform/session-access.js'
import {
  SessionIdentityUnavailable,
  verifySessionToken,
} from '../platform/session-verifier.js'
import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
} from '@876/core/service-auth/claims'

import { requireInternalKey } from './internal-auth.js'
import { sendProjectsError } from './result.js'
import { effectiveModules } from '../modules/module-state/index.js'
import { requireModules } from './module-access.js'

export type SessionRequirement = {
  permission?: string
  module?: string
  anyPermission?: readonly string[]
}

export type SessionPrincipal = {
  userId: string
  organizationId: string
  permissions: string[]
  modules: string[]
}

const SESSION_KEY = 'session'

export function getSessionPrincipal(res: Response): SessionPrincipal | null {
  const principal = (res.locals as Record<string, unknown>)[SESSION_KEY]
  if (!principal || typeof principal !== 'object') return null
  const candidate = principal as Partial<SessionPrincipal>
  if (typeof candidate.userId !== 'string') return null
  return candidate as SessionPrincipal
}

export function getSessionUserId(res: Response): string | null {
  return getSessionPrincipal(res)?.userId ?? null
}

function readBearerToken(req: Request): string | null {
  const authorization = req.header('authorization') ?? ''
  if (!authorization.toLowerCase().startsWith('bearer ')) return null
  const token = authorization.slice('Bearer '.length).trim()
  return token || null
}

/**
 * Session-tier guard for the native mobile client. Verifies the Core-issued
 * bearer, binds the token organization to the path organization, resolves the
 * caller's app access from Core, and enforces the module/permission
 * requirement mirrored from the web BFF's `requireApiAccess`/`requireAppAccess`
 * requirement. Composed surfaces pass `anyPermission` instead of a single
 * permission and leave the module unset.
 *
 * On the session path any client-supplied `x-actor-permissions` value is
 * untrusted, so the guard replaces it with the Core-resolved permission set
 * that downstream `mutationContext` readers already consume.
 */
export function requireSessionAccess(
  requirement: SessionRequirement
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const token = readBearerToken(req)
      if (!token) return sendProjectsError(res, 'projects/unauthorized')

      const verified = await verifySessionToken(token)
      if (!verified) return sendProjectsError(res, 'projects/unauthorized')

      const { organizationId } = req.params as {
        organizationId?: string
      }
      if (!organizationId || verified.organizationId !== organizationId)
        return sendProjectsError(res, 'projects/forbidden')

      const result = await resolveSessionAccess({
        token,
        userId: verified.userId,
        organizationId,
      })
      if (result.status === 'unavailable')
        return sendProjectsError(res, 'projects/identity-unavailable')
      if (result.status === 'denied')
        return sendProjectsError(res, 'projects/forbidden')

      const { access } = result
      const effective = await effectiveModules(organizationId, access.modules)
      if (effective.error)
        return sendProjectsError(res, 'projects/identity-unavailable')
      const modules = effective.data
      if (requirement.module && !modules.includes(requirement.module))
        return sendProjectsError(res, 'projects/forbidden')
      if (
        requirement.permission &&
        !access.permissions.includes(requirement.permission)
      )
        return sendProjectsError(res, 'projects/forbidden')
      if (
        requirement.anyPermission !== undefined &&
        !requirement.anyPermission.some((permission) =>
          access.permissions.includes(permission)
        )
      )
        return sendProjectsError(res, 'projects/forbidden')

      res.locals[SESSION_KEY] = {
        userId: access.userId,
        organizationId: access.organizationId,
        permissions: access.permissions,
        modules,
      } satisfies SessionPrincipal
      req.headers['x-actor-permissions'] = access.permissions.join(',')

      agentSessionActivity(req, res, next)
    } catch (error) {
      if (error instanceof SessionIdentityUnavailable)
        return sendProjectsError(res, 'projects/identity-unavailable')
      next(error)
    }
  }
}

/**
 * Accepts a first-party service credential or a verified user session on one
 * route. A presented service credential is always judged by the internal
 * guard, so an invalid or under-scoped token never falls through to session
 * handling: a misconfigured first-party caller stays loud instead of silently
 * changing authority. Internal callers keep attesting their actor through
 * `x-actor-permissions` as before.
 */
export function requireInternalKeyOrSession(
  requirement: SessionRequirement
): RequestHandler {
  const session = requireSessionAccess(requirement)
  return (req: Request, res: Response, next: NextFunction) => {
    const presentsServiceCredential = [
      SERVICE_TOKEN_HEADER,
      API_KEY_HEADER,
    ].some((name) => req.header(name)?.trim())

    if (presentsServiceCredential || readBearerToken(req)?.startsWith('pjdt_'))
      return requireInternalKey(req, res, (error?: unknown) => {
        if (error) return next(error)
        if (!requirement.module) return next()
        void requireModules(requirement.module)(req, res, next).catch(next)
      })
    return session(req, res, next)
  }
}
