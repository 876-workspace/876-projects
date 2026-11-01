import { fromDbUnixSeconds } from '../../platform/timestamps.js'

export type ProjectDependencySummary = {
  id: string
  key: string
  name: string
  slug: string
  status: string
  health: string
}

export type SerializedProjectDependency = {
  object: 'projects.project-dependency'
  id: string
  tenantId: string
  projectId: string
  blockedByProjectId: string
  createdByUserId: string | null
  createdAt: number
  blockedByProject?: ProjectDependencySummary
  project?: ProjectDependencySummary
}

export function serializeProjectDependency(row: {
  id: string
  tenantId: string
  projectId: string
  blockedByProjectId: string
  createdByUserId: string | null
  createdAt: bigint
  blockedByProject?: {
    id: string
    key: string
    name: string
    slug: string
    status: string
    health: string
  } | null
  project?: {
    id: string
    key: string
    name: string
    slug: string
    status: string
    health: string
  } | null
}): SerializedProjectDependency {
  return {
    object: 'projects.project-dependency',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    blockedByProjectId: row.blockedByProjectId,
    createdByUserId: row.createdByUserId,
    createdAt: fromDbUnixSeconds(row.createdAt),
    ...(row.blockedByProject ? { blockedByProject: row.blockedByProject } : {}),
    ...(row.project ? { project: row.project } : {}),
  }
}
