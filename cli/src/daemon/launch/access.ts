import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'
import type { ProjectsClient } from '@876/projects'

import {
  clampDelegatedRoute,
  profileAccess,
  readDelegationAccess,
  unverifiedAccessMessage,
} from '../delegation-access.js'
import type { DelegationApi } from '../delegations.js'
import type { InstallRoute } from '../launch-target.js'

/** Limits nested CLI launches to the credential of the calling worker. */
export async function resolveLaunchCapabilities(
  api: Pick<DelegationApi, 'projects' | 'organizationId'>,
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
  if (
    !ceiling.has('execution.delegate') ||
    (orchestrator &&
      (parentRole !== 'orchestrator' ||
        defaults.some((capability) => !ceiling.has(capability)))) ||
    grants.some((capability) => !ceiling.has(capability))
  )
    return {
      error: 'The launcher credential does not authorize this delegation.',
    }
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
      /** Why the policy could not be verified, or null when it was. */
      unverified: string | null
    }
  | {
      ok: false
      code: 'access-unverified' | 'access-unsupported'
      error: string
    }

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
  if (permitted.length) return { ok: true, permitted, unverified }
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
