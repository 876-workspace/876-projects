import {
  DELEGATION_ACCESS_ORG_KEY,
  DELEGATION_ACCESS_PERSONAL_KEY,
  delegatedHarnessAccessSchema,
  type DelegatedHarnessAccess,
} from '@876/projects/preferences'
import type { ProjectsClient } from '@876/projects'
import type { InstallRoute } from './launch-target.js'
import { ROOT_SANDBOX_ENV } from './root-sandbox.js'

export type DelegationAccessPolicy = {
  mode: DelegatedHarnessAccess
  verified: boolean
}

/** Never infer a trusted default from an unavailable, stale or malformed settings response. */
export async function readDelegationAccess(
  projects: Pick<ProjectsClient, 'preferences'>,
  organizationId: string,
  initiatingUser: string | null
): Promise<DelegationAccessPolicy> {
  const keys = [
    DELEGATION_ACCESS_ORG_KEY,
    ...(initiatingUser ? [DELEGATION_ACCESS_PERSONAL_KEY] : []),
  ]
  try {
    const result = await projects.preferences.list(
      organizationId,
      { keys, ...(initiatingUser ? { userId: initiatingUser } : {}) },
      { signal: AbortSignal.timeout(4000) }
    )
    if (!result.error) {
      const replies = keys.map((key) =>
        delegatedHarnessAccessSchema.safeParse(
          result.data.find((row) => row.key === key)?.value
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
    }
  } catch {
    // Treat a network failure as an unverified policy, not permission to escalate.
  }
  return { mode: 'standard', verified: false }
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
