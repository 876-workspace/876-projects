import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type {
  ListView,
  ListViewResourceKey,
  ResourceViewCountsParams,
  ResourceViewListParams,
} from '@876/projects/list-views'
import {
  decodeViewState,
  RESOURCE_VIEWS,
  type ResourceViewsDefinition,
} from '@876/projects/views'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { canAccess, resolveAccessContext } from '@/lib/auth/access-context'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

import { isListViewResource, listAccess } from './list-access'

/** What the API needs to know about the person behind a view request. */
export type ListViewActor = {
  actorUserId: string
  actorPermissions: readonly string[]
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
  return {
    actorUserId: userId,
    actorPermissions:
      access.status === 'ok' && canAccess(access.context, 'projects.edit')
        ? ['projects.edit']
        : [],
  }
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
  resource: string | null | undefined
): Promise<Authorized> {
  if (!isListViewResource(resource))
    return { response: badViewRequest('This list has no views.') }
  const auth = await requireApiAccess(listAccess(resource))
  if (auth.response) return { response: auth.response }
  return {
    response: null,
    resource,
    orgId: auth.orgId,
    actor: await listViewActor(auth.orgId, auth.userId),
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
  const access = await authorizeListView(view.data.resourceKey)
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

/**
 * Reads the view parameters the browser sends. A value that does not decode
 * answers 400 here; nothing reaches the API unfiltered.
 */
export function readViewParams(
  search: URLSearchParams,
  resourceKey: ListViewResourceKey
): (ResourceViewListParams & { error?: undefined }) | { error: string } {
  const resource: ResourceViewsDefinition = RESOURCE_VIEWS[resourceKey]!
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
    view: search.get('view') ?? `system:${resource.defaultView}`,
    filter: decoded.state.filter,
    sort: decoded.state.sort,
  }
}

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
