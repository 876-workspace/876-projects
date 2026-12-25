import { getError, type ProjectsError } from '../../http/errors.js'
import { resolveProject } from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import type { ListViewParams } from '../../platform/views/resolve-list-query.js'
import type { ListViewer } from '../list-views/index.js'
import { goalViewWhere, resolveGoalView } from './goal-view.js'
import * as repository from './goal-list.repository.js'
import {
  serializeGoal,
  type SerializedGoal,
} from './work-structure.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

/** A caller with no identity, limited to the projects the request may read. */
function anonymousViewer(
  readableProjectIds: readonly string[] | undefined
): ListViewer {
  return {
    userId: null,
    permissions: [],
    readableProjectIds: readableProjectIds
      ? new Set(readableProjectIds)
      : null,
  }
}

export async function listOrganizationGoals(
  organizationId: string,
  query: repository.GoalCollectionQuery &
    ListViewParams & { starting_after?: string; ending_before?: string },
  viewer: ListViewer = anonymousViewer(query.readableProjectIds)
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
  const view = await resolveGoalView(organizationId, tenant.id, query, viewer)
  if (view.error !== null) return { data: null, error: view.error }
  if (view.data) {
    const page = await repository.pageOfViewGoals(
      goalViewWhere(tenant.id, { ...query, projectId }, view.data.where),
      view.data.orderBy,
      {
        startingAfter: query.starting_after ?? query.after,
        endingBefore: query.ending_before,
        limit: query.limit ?? 25,
      }
    )
    const items = page.rows.map(serializeGoal)
    return {
      data: {
        items,
        hasMore: page.hasMore,
        ...(page.hasMore && items.length > 0 && !query.ending_before
          ? { nextCursor: items.at(-1)!.id }
          : {}),
        totalCount: page.totalCount,
      },
      error: null,
    }
  }

  const rows = await repository.listOrganizationGoals(tenant.id, { ...query, projectId })
  const limit = query.limit ?? rows.length
  const items = rows.slice(0, limit)
  const hasMore = rows.length > limit
  return {
    data: {
      items: items.map(serializeGoal),
      hasMore,
      ...(hasMore && items.length > 0 ? { nextCursor: items.at(-1)!.id } : {}),
      ...(query.limit === undefined ? { totalCount: rows.length } : {}),
    },
    error: null,
  }
}
