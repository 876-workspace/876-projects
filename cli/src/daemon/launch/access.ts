import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'
import type { ProjectsClient } from '@876/projects'

import {
  clampDelegatedRoute,
  profileAccess,
  readDelegationAccess,
  unverifiedAccessMessage,
} from '../delegation-access.js'
import type { InstallRoute } from '../launch-target.js'

/** Limits nested CLI launches to the credential of the calling worker. */
export async function resolveLaunchCapabilities(
  api: { projects: ProjectsClient; organizationId: string },
  parentExecutionId: string,
  orchestrator: boolean,
  grants: readonly string[] = []
): Promise<
  | { capabilities?: string[]; parentExecutionId?: string; error?: never }
  | { capabilities?: never; parentExecutionId?: never; error: string }
> {
  const token = process.env.PROJECTS_DELEGATION_TOKEN
  if (!token) return {}
  const verified = await api.projects.delivery.delegation.verify(
    api.organizationId,
    token,
    { signal: AbortSignal.timeout(15_000) }
  )
  if (verified.error) return { error: verified.error.message }
  const parent = verified.data
  // A token naming another execution launches under its own execution.
  const mismatched = parent.executionId !== parentExecutionId
  const parentRole = parent.scopeRole ?? 'worker'
  const ceiling = new Set<string>(
    parent.capabilities ?? ROLE_CAPABILITIES[parentRole]
  )
  const defaults = ROLE_CAPABILITIES[orchestrator ? 'orchestrator' : 'worker']
  const refused = (reason: string) => ({
    error: `The launcher credential does not authorize this delegation: ${reason}`,
  })
  if (orchestrator && parentRole !== 'orchestrator')
    return refused(
      'only an orchestrator may launch an orchestrator. Pass --role implementer, or launch from an orchestrator session.'
    )
  const missing = [
    ...new Set(
      [
        'execution.delegate',
        ...(orchestrator ? defaults : []),
        ...grants,
      ].filter((capability) => !ceiling.has(capability))
    ),
  ]
  if (missing.length)
    return refused(
      `it does not hold ${missing.join(', ')}. ${
        missing.some((capability) => grants.includes(capability))
          ? 'Remove them from --grant, or launch'
          : 'Launch'
      } from a session that holds them.`
    )
  return {
    capabilities: [
      ...new Set([
        ...defaults.filter((capability) => ceiling.has(capability)),
        ...grants,
      ]),
    ],
    ...(mismatched ? { parentExecutionId: parent.executionId } : {}),
  }
}

type RouteCandidate = { name: string; route: InstallRoute }

export type LaunchAccess<T extends RouteCandidate> =
  | {
      ok: true
      /** Candidates whose route the access policy lets this launch use. */
      permitted: Array<T & { route: InstallRoute }>
      /** The requested route after policy clamping. */
      route: InstallRoute
      /** Why the policy could not be verified, or null when it was. */
      unverified: string | null
    }
  | {
      ok: false
      code: 'access-unverified' | 'access-unsupported'
      error: string
    }

export type LaunchAccessResult =
  | {
      ok: true
      name: string
      route: InstallRoute
      unverified: string | null
    }
  | Extract<LaunchAccess<RouteCandidate>, { ok: false }>

/**
 * Applies the organization and personal access policy to each candidate
 * route: clamps the route to the policy, and refuses when none can enforce
 * it. An unverified policy falls back to each route's own profile access.
 */
export async function resolveLaunchAccess<T extends RouteCandidate>(
  projects: Pick<ProjectsClient, 'preferences'>,
  organizationId: string,
  initiatingUser: string | null,
  candidates: readonly T[],
  routeName: string
): Promise<LaunchAccess<T>> {
  const policy = await readDelegationAccess(
    projects,
    organizationId,
    initiatingUser
  )
  const unverified = policy.verified ? null : policy.reason
  const permitted = candidates.flatMap((candidate) => {
    const mode = policy.verified ? policy.mode : profileAccess(candidate.route)
    const route = mode ? clampDelegatedRoute(candidate.route, mode) : null
    return route ? [{ ...candidate, route }] : []
  })
  const route =
    permitted.find((candidate) => candidate.name === routeName)?.route ??
    permitted[0]?.route
  if (route) return { ok: true, permitted, route, unverified }
  return unverified
    ? {
        ok: false,
        code: 'access-unverified',
        error: unverifiedAccessMessage(unverified, routeName, false),
      }
    : {
        ok: false,
        code: 'access-unsupported',
        error:
          'No matching route can enforce standard worker access. Select a local process route.',
      }
}

/** Resolves one launch route's access policy, choosing its matching candidate again. */
export async function resolveLaunchRouteAccess<
  T extends RouteCandidate & { name: string },
>(params: {
  projects: Pick<ProjectsClient, 'preferences'>
  organizationId: string
  initiatingUser: string | null
  routeName: string
  route: InstallRoute
  candidates: readonly T[]
}): Promise<LaunchAccessResult> {
  const selected = params.candidates.find(
    (candidate) => candidate.name === params.routeName
  )
  const accessed = await resolveLaunchAccess(
    params.projects,
    params.organizationId,
    params.initiatingUser,
    [selected ?? { name: params.routeName, route: params.route }],
    params.routeName
  )
  if (!accessed.ok) return accessed
  return {
    ok: true,
    name: params.routeName,
    route: accessed.route,
    unverified: accessed.unverified,
  }
}

/** Warnings the chosen route's access mode earns before launch. */
export function accessWarnings(
  route: InstallRoute,
  unverified: string | null
): string[] {
  return [
    ...(unverified
      ? [
          `Worker preferences could not be verified (${unverified}); using ${route.access} access from the route's own profile in ~/.876/accounts.json.`,
        ]
      : []),
    ...(route.access === 'standard'
      ? [
          'Using standard worker access and the harness’s normal permission checks; extra route arguments are not passed.',
        ]
      : []),
  ]
}
