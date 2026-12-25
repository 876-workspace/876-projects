import type { CoordinationViewer } from '../coordination/coordination.viewer.js'
import { canEditProjects } from '../coordination/coordination.viewer.js'
import type { ListViewRow } from './list-views.repository.js'

/** What the caller may see of one view; `readableProjectIds` null means every project. */
export type ListViewer = CoordinationViewer & {
  readableProjectIds: ReadonlySet<string> | null
  /** App roles the caller holds; a custom module may be limited to some. */
  roleKeys: readonly string[]
}

export function canReadProject(viewer: ListViewer, projectId: string) {
  return (
    viewer.readableProjectIds === null ||
    viewer.readableProjectIds.has(projectId)
  )
}

export function canSeeListView(row: ListViewRow, viewer: ListViewer) {
  if (row.projectId && !canReadProject(viewer, row.projectId)) return false
  return (
    row.visibility === 'organization' ||
    (viewer.userId !== null && row.ownerUserId === viewer.userId)
  )
}

/** The owner edits a view; people who may edit projects edit shared ones. */
export function canEditListView(row: ListViewRow, viewer: ListViewer) {
  return (
    (viewer.userId !== null && row.ownerUserId === viewer.userId) ||
    (row.visibility === 'organization' && canEditProjects(viewer))
  )
}
