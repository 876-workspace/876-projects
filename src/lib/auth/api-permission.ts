import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { AccessContext } from '@876/projects/shared/core/access/index'

import {
  canAccess,
  canAccessModule,
  hasAccessFeature,
  resolveAccessContext,
} from './access-context.js'
import { getProjectsApiContext } from './api-context.js'
import { getProjectsContextResult } from './context.js'
import { shouldReauthenticate } from './reauth.js'
import { getAuthSession, isSignedSession } from './session.js'

import type { ApiAccess, ApiContext } from '@/types/access'

type ResolvedApiAccess =
  | {
      response: Response
      context?: undefined
      orgId?: undefined
      userId?: undefined
    }
  | {
      response: null
      context: AccessContext
      orgId: string
      userId: string
    }

async function sessionAccessToken(): Promise<string | null> {
  const session = await getAuthSession()
  return isSignedSession(session) ? (session.accessToken ?? null) : null
}

const sessionEnded = () =>
  apiJson({ error: 'Your session has ended. Sign in again.' }, { status: 401 })

const unverified = () =>
  apiJson(
    { error: 'Access could not be verified. Try again shortly.' },
    { status: 503 }
  )

/**
 * Why there is no context: the context comes from the same read as the
 * permissions, so its failures are answered as theirs are.
 */
async function missingContextResponse(): Promise<Response> {
  const result = await getProjectsContextResult()
  if (result.status === 'signed-out' && result.rejected) return sessionEnded()
  if (result.status === 'unavailable') return unverified()
  return apiJson({ error: 'Unauthorized.' }, { status: 401 })
}

async function resolveApiAccess(): Promise<ResolvedApiAccess> {
  const context = await getProjectsApiContext()
  if (!context) return { response: await missingContextResponse() }

  const resolution = await resolveAccessContext(context.userId, context.orgId)
  if (
    resolution.status === 'unavailable' &&
    shouldReauthenticate(resolution.code, await sessionAccessToken())
  )
    return { response: sessionEnded() }
  if (resolution.status === 'unavailable') return { response: unverified() }

  return {
    response: null,
    context: resolution.context,
    orgId: context.orgId,
    userId: context.userId,
  }
}

/**
 * Authorizes a route handler before it touches the owning client.
 *
 * A route handler answers with a status, it never redirects: redirecting an API
 * authorization failure unmounts the app chrome and hides the real result from
 * the caller (`.claude/rules/access-control.md`). An outage is reported as 503
 * rather than 403, so a provider failure is not presented to the user as a
 * denial.
 */
export async function requireApiPermission(
  permission: string
): Promise<ApiContext> {
  const access = await resolveApiAccess()
  if (access.response) return access

  if (!canAccess(access.context, permission))
    return {
      response: apiJson({ error: 'Forbidden.' }, { status: 403 }),
    }

  return { response: null, orgId: access.orgId, userId: access.userId }
}

/**
 * Requires commercial module entitlement(s) and a user permission. A composed
 * report may list several modules; every listed module is required. Modules in
 * `report` are never required: the answer says whether each one is available,
 * so a route needs one access call for both.
 */
export async function requireApiAccess<
  const Reported extends string = never,
>(requirement: {
  module: string | readonly string[]
  permission?: string
  anyPermission?: readonly string[]
  feature?: string
  /** Modules to report on without requiring them. */
  report?: readonly Reported[]
}): Promise<ApiAccess<Reported>> {
  const access = await resolveApiAccess()
  if (access.response) return access

  if (!requirement.permission && requirement.anyPermission === undefined)
    return { response: apiJson({ error: 'Forbidden.' }, { status: 403 }) }

  const modules = [requirement.module].flat()
  if (!modules.every((module) => canAccessModule(access.context, module)))
    return {
      response: apiJson({ error: 'Forbidden.' }, { status: 403 }),
    }

  if (
    requirement.permission &&
    !canAccess(access.context, requirement.permission)
  )
    return {
      response: apiJson({ error: 'Forbidden.' }, { status: 403 }),
    }

  if (
    requirement.anyPermission !== undefined &&
    !requirement.anyPermission.some((permission) =>
      canAccess(access.context, permission)
    )
  )
    return {
      response: apiJson({ error: 'Forbidden.' }, { status: 403 }),
    }

  if (
    requirement.feature &&
    !hasAccessFeature(access.context, requirement.feature)
  )
    return { response: apiJson({ error: 'Forbidden.' }, { status: 403 }) }

  const reported = requirement.report && {
    modules: Object.fromEntries(
      requirement.report.map((module) => [
        module,
        canAccessModule(access.context, module),
      ])
    ),
  }
  return {
    response: null,
    orgId: access.orgId,
    userId: access.userId,
    ...reported,
  } as ApiAccess<Reported>
}
