/**
 * Where a person's favourites, default view and pins for a list are kept. A
 * project's list has its own, because it also offers views that no other list
 * can open.
 */
export function listPreferenceKey(resource: string, projectId?: string) {
  if (!projectId) return resource
  const project = projectId.toLowerCase().replace(/[^a-z0-9-]+/g, '-')
  return `${resource}.project.${project}`
}
