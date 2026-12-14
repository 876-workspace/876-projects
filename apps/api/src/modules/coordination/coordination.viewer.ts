/**
 * The caller as the coordination services see it. `permissions` is null when
 * the caller presented no permission list (service-credential tier), which
 * the issue module also treats as unrestricted.
 */
export type CoordinationViewer = {
  userId: string | null
  permissions: readonly string[] | null
  /** The organization's enabled modules; report views are checked against them. */
  modules?: () => Promise<readonly string[] | null>
  /** Trusted project read decision; returns the verified canonical Project ID. */
  readablePlanProject?: (projectRef: string) => Promise<string | null>
}

export function canEditProjects(viewer: CoordinationViewer): boolean {
  return (
    viewer.permissions === null || viewer.permissions.includes('projects.edit')
  )
}
