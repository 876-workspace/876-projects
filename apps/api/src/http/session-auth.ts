import { agentSessionActivity } from '../modules/agent-sessions/agent-session.activity.js'
import type { NextFunction, Request, RequestHandler, Response } from 'express'

import { SessionIdentityUnavailable } from '../platform/identity-unavailable.js'
import { providers } from '../providers/index.js'
import { providerSelections } from '../configuration/providers.js'

import {
  requireInternalKey,
  requireOperatorReadOrInternal,
} from './internal-auth.js'
import { SESSION_KEY } from './person-attestation.js'
import { sendProjectsError } from './result.js'
import { effectiveModules } from '../modules/module-state/module-state.service.js'
import { requireModules } from './module-access.js'

export type SessionRequirement = {
  operatorRead?: boolean
  permission?: string
  module?: string
  anyPermission?: readonly string[]
}

export type SessionPrincipal = {
  userId: string
  organizationId: string
  permissions: string[]
  modules: string[]
  membershipId?: string
  organizationRole?: string
  memberType?: 'member' | 'guest' | 'unknown'
}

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

/**
 * The human user behind a request, when known. A verified user session always
 * names its own user. The `x-actor-user-id` header is accepted only from a
 * first-party service credential that is not a delegated worker.
 */
export function getActorUserId(req: Request, res: Response): string | null {
  const sessionUserId = getSessionUserId(res)
  if (sessionUserId) return sessionUserId
  if (res.locals.projectsDelegation) return null
  if (res.locals.projectsAuth?.role !== 'service') return null
  const attested = req.header('x-actor-user-id')?.trim()
  return attested || null
}

/**
 * The person to record as creator of a Run this request opens: a verified one,
 * else the person of the session that makes it, else the one a first-party
 * service names. Provenance only; no session takes rights from it.
 */
export async function resolveRunCreatorUserId(
  req: Request,
  res: Response
): Promise<string | null> {
  const verified = getSessionUserId(res)
  if (verified) return verified

  const { organizationId } = req.params
  const delegated = res.locals.projectsDelegation as
    { executionId: string } | undefined
  const sessionId =
    delegated?.executionId ?? req.header('x-876-agent-session')?.trim()
  const session =
    sessionId && typeof organizationId === 'string'
      ? await (
          await import('../modules/delivery/delivery.run-creator-service.js')
        ).findExecutionPerson(organizationId, sessionId)
      : null
  return (
    session?.personUserId ??
    getActorUserId(req, res) ??
    (delegated ? (session?.runCreatorUserId ?? null) : null)
  )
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

      const verified = await providers.identity.verifySessionToken(token)
      if (!verified) return sendProjectsError(res, 'projects/unauthorized')

      const { organizationId } = req.params as {
        organizationId?: string
      }
      if (!organizationId || verified.organizationId !== organizationId)
        return sendProjectsError(res, 'projects/forbidden')

      const result = await providers.identity.resolveSessionAccess({
        token,
        userId: verified.userId,
        organizationId,
      })
      if (result.status === 'unavailable')
        return sendProjectsError(res, 'projects/identity-unavailable')
      if (result.status === 'denied')
        return sendProjectsError(res, 'projects/forbidden')

      const { access } = result
      const selection = providerSelections()
      const entitled = await providers.entitlements.resolveModules(
        organizationId,
        selection.identity === selection.entitlements
          ? access.modules
          : undefined
      )
      if (entitled === null)
        return sendProjectsError(res, 'projects/identity-unavailable')
      const effective = await effectiveModules(organizationId, entitled)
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
        ...(access.membershipId !== undefined
          ? { membershipId: access.membershipId }
          : {}),
        ...(access.organizationRole !== undefined
          ? { organizationRole: access.organizationRole }
          : {}),
        ...(access.memberType !== undefined
          ? { memberType: access.memberType }
          : {}),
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
      providers.identity.serviceTokenHeader,
      providers.identity.apiKeyHeader,
    ].some((name) => req.header(name)?.trim())

    if (presentsServiceCredential || readBearerToken(req)?.startsWith('pjdt_'))
      return (
        requirement.operatorRead
          ? requireOperatorReadOrInternal
          : requireInternalKey
      )(req, res, (error?: unknown) => {
        if (error) return next(error)
        if (!requirement.module) return next()
        void requireModules(requirement.module)(req, res, next).catch(next)
      })
    return session(req, res, next)
  }
}
