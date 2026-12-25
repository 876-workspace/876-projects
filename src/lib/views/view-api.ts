import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type {
  IssueListScope,
  ListScope,
  ListView,
  ListViewResourceKey,
  ResourceViewCountsParams,
  ResourceViewListParams,
} from '@876/projects/list-views'
import { decodeViewState, RESOURCE_VIEWS } from '@876/projects/views'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { DATA_TABLE_DEFAULT_LIMIT } from '@/components/ui/lib/data-table-limit'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { canAccess, resolveAccessContext } from '@/lib/auth/access-context'
import { requireApiAccess } from '@/lib/auth/api-permission'
import type { ViewListParams } from '@/lib/client/list-views'
import { projects } from '@/lib/clients/projects'
import { callerRoleKeys } from '@/lib/custom-modules/module-access'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

import { isListViewResource, listAccess } from './list-access'

/** What the API needs to know about the person behind a view request. */
export type ListViewActor = {
  actorUserId: string
  actorPermissions: readonly string[]
  /** Set for lists that show what this membership's teams may see. */
  actorMembershipId?: string
  /** A custom module may be limited to some of the app's roles. */
  actorRoleKeys?: readonly string[]
}

/**
 * The signed-in person as the list view endpoints see them. The API lets
 * people who edit projects change shared views, so only that right is named.
 */
export async function listViewActor(
  orgId: string,
  userId: string
): Promise<ListViewActor> {
  const access = await resolveAccessContext(userId, orgId)
  if (access.status !== 'ok')
    return { actorUserId: userId, actorPermissions: [] }
  const { context } = access
  return {
    actorUserId: userId,
    actorPermissions: canAccess(context, 'projects.edit')
      ? ['projects.edit']
      : [],
    actorRoleKeys: callerRoleKeys(context.permissions),
  }
}

const TEAM_LISTS: readonly ListViewResourceKey[] = [
  'projects.teams',
  'projects.triage',
  'projects.users',
]

/** `listViewActor` for reading one list's rows, counts and fields. */
export async function listRowsActor(
  resource: ListViewResourceKey,
  orgId: string,
  userId: string
): Promise<ListViewActor> {
  const [actor, actorMembershipId] = await Promise.all([
    listViewActor(orgId, userId),
    TEAM_LISTS.includes(resource)
      ? resolveTeamActorMembershipId(orgId, userId)
      : null,
  ])
  return actorMembershipId ? { ...actor, actorMembershipId } : actor
}

type Authorized =
  | { response: Response }
  | {
      response: null
      resource: ListViewResourceKey
      orgId: string
      actor: ListViewActor
    }

/** Checks that the caller may open the list a view request is about. */
export async function authorizeListView(
  resource: string | null | undefined,
  /** The project the list is a tab of. */
  project?: string | null
): Promise<Authorized> {
  if (!isListViewResource(resource))
    return { response: badViewRequest('This list has no views.') }
  const auth = await requireApiAccess(listAccess(resource, project))
  if (auth.response) return { response: auth.response }
  return {
    response: null,
    resource,
    orgId: auth.orgId,
    actor: await listRowsActor(resource, auth.orgId, auth.userId),
  }
}

/** The view named in a route, when its list is open to the caller. */
export async function authorizeSavedView(id: string) {
  // Any list permission proves the session; the view's own list decides next.
  const auth = await requireApiAccess({
    module: [],
    anyPermission: ['issues.view', 'projects.view'],
  })
  if (auth.response) return { response: auth.response }
  const actor = await listViewActor(auth.orgId, auth.userId)
  const view = await projects.listViews.retrieve(auth.orgId, id, actor)
  if (view.error) return { response: viewFailure(view.error) }
  const access = await authorizeListView(
    view.data.resourceKey,
    view.data.projectId
  )
  if (access.response) return { response: access.response }
  return { response: null, orgId: auth.orgId, actor, view: view.data }
}

/** Fills in owner names, which the API does not hold. */
export async function withOwnerNames(
  orgId: string,
  views: readonly ListView[]
): Promise<ListView[]> {
  if (views.length === 0) return []
  const { labels } = await loadMemberLabels(orgId)
  return views.map((view) => ({
    ...view,
    ownerName: labels[view.ownerUserId] ?? null,
  }))
}

/** A custom module's list opens on all its records. */
const defaultView = (resource: ListViewResourceKey) =>
  RESOURCE_VIEWS[resource]?.defaultView ?? 'all'

/**
 * Reads the view parameters the browser sends. A value that does not decode
 * answers 400 here; nothing reaches the API unfiltered.
 */
export function readViewParams(
  search: URLSearchParams,
  resourceKey: ListViewResourceKey
): (ResourceViewListParams & { error?: undefined }) | { error: string } {
  const decoded = decodeViewState(
    {
      filter: search.get('filter') ?? undefined,
      sort: search.get('sort') ?? undefined,
    },
    // Fields an organization adds are known to the API only, so the fields of
    // the filter are checked there.
    undefined
  )
  if (!decoded.state)
    return { error: decoded.errors[0]?.message ?? 'Invalid view.' }
  return {
    view: search.get('view') ?? `system:${defaultView(resourceKey)}`,
    filter: decoded.state.filter,
    sort: decoded.state.sort,
  }
}

/** `readViewParams` with the search, page size and cursor of one page of rows. */
export function readViewListParams(
  search: URLSearchParams,
  resourceKey: ListViewResourceKey
): (ViewListParams & { error?: undefined }) | { error: string } {
  const params = readViewParams(search, resourceKey)
  if (params.error !== undefined) return params
  const limit = Number(search.get('limit') ?? DATA_TABLE_DEFAULT_LIMIT)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    return { error: 'The page size must be from 1 to 100.' }
  return {
    ...params,
    q: search.get('q')?.trim() || undefined,
    limit,
    startingAfter: search.get('starting_after') ?? undefined,
    endingBefore: search.get('ending_before') ?? undefined,
    ids: search.get('ids')?.split(',').filter(Boolean),
  }
}

const readScope = <Key extends string>(
  search: URLSearchParams,
  keys: readonly Key[]
): Partial<Record<Key, string>> =>
  Object.fromEntries(
    keys.flatMap((key) => (search.get(key) ? [[key, search.get(key)]] : []))
  ) as Partial<Record<Key, string>>

/** The one record whose Issues a list shows, such as a project or a cycle. */
export const readIssueScope = (search: URLSearchParams): IssueListScope =>
  readScope(search, ['project', 'team', 'goalId', 'cycleId', 'label'])

/** The record another list is kept inside, such as a project or a rule. */
export const readListScope = (search: URLSearchParams): ListScope =>
  readScope(search, ['project', 'team', 'endpoint', 'rule'])

/** `readViewParams` for the counts of a list's views or groups. */
export function readViewCountsParams(
  search: URLSearchParams,
  resourceKey: ListViewResourceKey
): (ResourceViewCountsParams & { error?: undefined }) | { error: string } {
  const params = readViewParams(search, resourceKey)
  if (params.error !== undefined) return params
  const views = search.get('views')?.split(',').filter(Boolean)
  return {
    view: search.has('view') || !views ? params.view : undefined,
    filter: params.filter,
    q: search.get('q')?.trim() || undefined,
    group: search.get('group') ?? undefined,
    views,
    scope:
      resourceKey === 'projects.issues'
        ? readIssueScope(search)
        : readListScope(search),
  }
}

/**
 * Answers a failed view request with the API's own code, so the page can tell
 * a view that no longer works (`views/…`) from an outage. A conflict carries
 * the view as it is now.
 */
export function viewFailure(error: {
  code: string
  message: string
  details?: unknown
}): Response {
  return Response.json(
    {
      data: null,
      error: {
        code: error.code,
        message: error.message,
        ...(error.code === 'projects/list-view-conflict'
          ? { details: error.details }
          : {}),
      },
    },
    { status: projectsErrorStatus(error.code) }
  )
}

export function badViewRequest(message: string): Response {
  return apiJson(
    { error: message },
    { status: 400, code: 'views/invalid-filter' }
  )
}
