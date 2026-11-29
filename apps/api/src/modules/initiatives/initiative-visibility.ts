import type { AccessibleProjectScope } from '../software/project-access.js'

/**
 * Project read restriction applied before any Initiative rollup, deployment
 * overview, or shipped report. Uses the caller's precomputed
 * `AccessibleProjectScope` from the one access function (`project-access.ts`).
 * When no scope is passed (in-process/system call) or the caller is
 * unrestricted, all ids pass through unchanged.
 */
export async function visibleProjectIds(
  _tenantId: string,
  projectIds: readonly string[],
  scope?: AccessibleProjectScope | null
): Promise<string[]> {
  if (!scope || scope.unrestricted) return [...projectIds]
  return projectIds.filter((id) => scope.readableIds.has(id))
}
