import { getError, type ProjectsError } from '../../http/errors.js'
import { resolveProject } from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './goal-list.repository.js'
import {
  serializeGoal,
  type SerializedGoal,
} from './work-structure.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export async function listOrganizationGoals(
  organizationId: string,
  query: repository.GoalCollectionQuery
): Promise<ServiceResult<{ items: SerializedGoal[]; hasMore: boolean; totalCount?: number }>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  let projectId = query.projectId
  if (projectId) {
    const project = await resolveProject(tenant.id, projectId)
    if (!project || (query.readableProjectIds && !query.readableProjectIds.includes(project.id)))
      return { data: null, error: getError('projects/project-not-found') }
    projectId = project.id
  }
  const rows = await repository.listOrganizationGoals(tenant.id, { ...query, projectId })
  const limit = query.limit ?? rows.length
  return {
    data: {
      items: rows.slice(0, limit).map(serializeGoal),
      hasMore: rows.length > limit,
      ...(query.limit === undefined ? { totalCount: rows.length } : {}),
    },
    error: null,
  }
}
