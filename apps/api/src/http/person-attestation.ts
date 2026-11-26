import type { Request, Response } from 'express'

import { SessionIdentityUnavailable } from '../platform/identity-unavailable.js'
import { providers } from '../providers/index.js'
import { sendProjectsError } from './result.js'

/** Where a verified user session is kept on `res.locals`. */
export const SESSION_KEY = 'session'

/**
 * Header the first-party web server sets to the signed-in user's own session
 * token. It is never read on its own: it counts only on a request that already
 * passed the service credential, and the server verifies it with the same
 * session verification the native client uses. A header naming a user
 * (`x-actor-user-id`, `x-actor-membership-id`) never proves a person.
 */
export const ACTOR_SESSION_TOKEN_HEADER = 'x-actor-session-token'

/**
 * Request signals that mark an agent or delegated caller rather than a person
 * (delegated worker, trimmed/case-insensitive `x-issue-actor-type: agent`, or
 * non-empty `x-876-agent-session`).
 */
export function hasAgentCallerSignals(
  header: (name: string) => string | undefined,
  locals: Record<string, unknown>
): boolean {
  return Boolean(
    locals.projectsDelegation ||
    Boolean(header('x-876-agent-session')?.trim()) ||
    header('x-issue-actor-type')?.trim().toLowerCase() === 'agent'
  )
}

/** Express helper wrapping `hasAgentCallerSignals`. */
export function isAgentRequest(
  req: Pick<Request, 'header'>,
  res: Pick<Response, 'locals'>
): boolean {
  return hasAgentCallerSignals((name) => req.header(name), res.locals)
}

/**
 * After a service credential has been accepted: if the caller also presented
 * the signed-in user's session token, verify it and record the person on the
 * request exactly as a session-tier request would. Returns true when the
 * request may continue.
 *
 * - No token: nothing changes (a plain service call stays a service).
 * - Invalid token, or no active membership in the path organization: the
 *   request is refused, never silently downgraded to the service tier.
 * - A delegated worker never reaches this function, and an agent caller that
 *   happens to hold a service key never becomes a person.
 */
export async function attestVerifiedPerson(
  req: Request,
  res: Response
): Promise<boolean> {
  const token = req.header(ACTOR_SESSION_TOKEN_HEADER)?.trim()
  if (!token) return true
  if (
    isAgentRequest(req, res) ||
    !['service', 'operator-read'].includes(
      res.locals.projectsAuth?.role as string
    )
  )
    return true

  const organizationId = (req.params as { organizationId?: string })
    .organizationId
  // A route without a path organization has nothing to check membership
  // against: the caller stays a service (never a person).
  if (!organizationId) return true
  try {
    const verified = await providers.identity.verifySessionToken(token)
    if (!verified) {
      sendProjectsError(res, 'projects/unauthorized')
      return false
    }
    // The token proves WHO the user is. Whether they act in the path
    // organization is the membership check below, so switching organizations
    // keeps working and a user without membership there gets 403.
    const result = await providers.identity.resolveSessionAccess({
      token,
      userId: verified.userId,
      organizationId,
    })
    if (result.status === 'unavailable') {
      sendProjectsError(res, 'projects/identity-unavailable')
      return false
    }
    if (result.status === 'denied') {
      sendProjectsError(res, 'projects/forbidden')
      return false
    }
    const { access } = result
    res.locals[SESSION_KEY] = {
      userId: access.userId,
      organizationId: access.organizationId,
      permissions: access.permissions,
      modules: access.modules,
      ...(access.membershipId !== undefined
        ? { membershipId: access.membershipId }
        : {}),
      ...(access.organizationRole !== undefined
        ? { organizationRole: access.organizationRole }
        : {}),
      ...(access.memberType !== undefined
        ? { memberType: access.memberType }
        : {}),
    }
    return true
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable) {
      sendProjectsError(res, 'projects/identity-unavailable')
      return false
    }
    throw error
  }
}
