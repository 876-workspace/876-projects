import {
  DELEGATION_ACCESS_ORG_KEY,
  DELEGATION_ACCESS_PERSONAL_KEY,
  delegatedHarnessAccessSchema,
  type DelegatedHarnessAccess,
} from '@876/projects/preferences'
import type { ProjectsClient } from '@876/projects'
import type { InstallRoute } from './launch-target.js'
import { ROOT_SANDBOX_ENV } from './root-sandbox.js'

export type DelegationAccessPolicy =
  | { verified: true; mode: DelegatedHarnessAccess }
  | { verified: false; reason: string }

/**
 * Never infer an access mode from an unavailable, stale or malformed settings
 * response: an unverified policy names its cause and the caller decides what
 * the launch may do.
 */
export async function readDelegationAccess(
  projects: Pick<ProjectsClient, 'preferences'>,
  organizationId: string,
  initiatingUser: string | null
): Promise<DelegationAccessPolicy> {
  const keys = [
    DELEGATION_ACCESS_ORG_KEY,
    ...(initiatingUser ? [DELEGATION_ACCESS_PERSONAL_KEY] : []),
  ]
  let reason = 'the worker preferences are missing or malformed'
  try {
    const result = await projects.preferences.list(
      organizationId,
      { keys, ...(initiatingUser ? { userId: initiatingUser } : {}) },
      { signal: AbortSignal.timeout(4000) }
    )
    if (!result.error) {
      const replies = keys.map((key) =>
        delegatedHarnessAccessSchema.safeParse(
          result.data.preferences.find((row) => row.key === key)?.value
        )
      )
      if (replies.every((reply) => reply.success))
        return {
          mode: replies.some(
            (reply) => reply.success && reply.data === 'standard'
          )
            ? 'standard'
            : 'trusted',
          verified: true,
        }
    } else reason = `the Projects API answered: ${result.error.message}`
  } catch (error) {
    reason = `the Projects API could not be reached${error instanceof Error ? ` (${error.message})` : ''}`
  }
  return { verified: false, reason }
}

/**
 * The access an unverified launch may use: the route's own value from the
 * local profile, never a default. `chosen` is what the caller asked for with
 * `--access`.
 */
export function profileAccess(
  route: Pick<InstallRoute, 'access'>,
  chosen?: DelegatedHarnessAccess
): DelegatedHarnessAccess | null {
  return chosen ?? route.access ?? null
}

/** The failure for a launch whose access cannot be verified and has no local value. */
export function unverifiedAccessMessage(
  reason: string,
  routeName: string,
  canChoose: boolean
): string {
  return `Worker access could not be verified: ${reason}. Route ${routeName} sets no access in ~/.876/accounts.json, so no worker was started. ${
    canChoose
      ? 'Retry when Projects is reachable, set "access" on the install, or pass --access standard to launch with standard access.'
      : 'Retry when Projects is reachable or set "access" on the install in ~/.876/accounts.json.'
  }`
}

/** Apply to every candidate before admission and usage can switch routes. */
export function clampDelegatedRoute(
  route: InstallRoute,
  mode: DelegatedHarnessAccess
): InstallRoute | null {
  if (mode === 'trusted' && route.access !== 'standard') return route
  // T3 owns its thread permission mode and the current adapter cannot verify or set it.
  if (route.runtime === 't3') return null
  const restricted: InstallRoute = { ...route, access: 'standard' }
  // Arbitrary extra arguments can override a harness's own permission settings.
  delete restricted.args
  delete restricted.rootSandbox
  if (restricted.env) {
    restricted.env = { ...restricted.env }
    delete restricted.env[ROOT_SANDBOX_ENV]
  }
  return restricted
}
