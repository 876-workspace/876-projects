import {
  NO_NAME_ACCESS,
  withRecordNames,
  type NameAccess,
} from '../../platform/activity-names.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './activity.repository.js'
import type { ActivityQuery } from './activity.schemas.js'
import {
  encodeActivityCursor,
  serializeActivityItem,
  type SerializedActivityItem,
} from './activity.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type ActivityFeed = {
  object: 'projects.activity-feed'
  items: SerializedActivityItem[]
  nextCursor: string | null
  hasMore: boolean
}

export async function listProjectActivity(
  organizationId: string,
  projectIdOrKey: string,
  query: ActivityQuery,
  access: { readableTeamIds?: readonly string[]; names?: NameAccess } = {}
): Promise<ServiceResult<ActivityFeed>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectIdOrKey)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  return listActivityForScope(tenant.id, project.id, {
    ...query,
    ...access,
  })
}

/** The same feed across several projects; `projectIds` undefined reads all. */
export async function listWorkspaceActivity(
  tenantId: string,
  query: ActivityQuery & {
    projectIds?: readonly string[]
    readableTeamIds?: readonly string[]
    names?: NameAccess
  }
): Promise<ServiceResult<ActivityFeed>> {
  const { projectIds, ...page } = query
  return listActivityForScope(tenantId, projectIds, page)
}

export async function listActivityForScope(
  tenantId: string,
  projectIds: string | readonly string[] | undefined,
  query: ActivityQuery & {
    readableTeamIds?: readonly string[]
    names?: NameAccess
  }
): Promise<ServiceResult<ActivityFeed>> {
  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const rows = await repository.listActivity(
    {
      tenantId,
      projectIds: typeof projectIds === 'string' ? [projectIds] : projectIds,
      readableTeamIds: query.readableTeamIds,
    },
    { limit, cursor: query.cursor, kind: query.kind, actor: query.actor }
  )
  const hasMore = rows.length > limit
  const paged = hasMore ? rows.slice(0, limit) : rows
  const serialized = paged.map(serializeActivityItem)
  // Filtered reads are the history surfaces, which show values by name. The
  // portal reads this feed without a filter and takes no values from it.
  const items = query.kind
    ? await withRecordNames(
        tenantId,
        serialized,
        { from: 'fromValue', to: 'toValue' },
        query.names ?? NO_NAME_ACCESS
      )
    : serialized
  const last = items[items.length - 1]
  return {
    data: {
      object: 'projects.activity-feed',
      items,
      nextCursor: hasMore && last ? encodeActivityCursor(last) : null,
      hasMore,
    },
    error: null,
  }
}
