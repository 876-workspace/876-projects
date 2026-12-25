import {
  encodeResourceViewQuery,
  LIST_VIEW_PATHS,
  listViewListSchema,
  listViewSchema,
  resourceCountsSchema,
  resourceViewFieldsSchema,
  viewOptionsSchema,
  type CreateListView,
  type ListViewResourceKey,
  type ResourceViewCountsParams,
  type UpdateListView,
  type ViewOptionsParams,
} from '../list-views.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import { deletedSchema, type ActorRequestOptions } from '../types.js'

/**
 * Service callers name the acting user and the permissions they hold. Without
 * a user only shared views are readable and none can be created.
 */
export interface ListViewRequestOptions extends ActorRequestOptions {
  actorPermissions?: readonly string[]
}

function actorHeaders({
  actorUserId,
  actorPermissions,
}: ListViewRequestOptions) {
  if (!actorUserId && !actorPermissions) return {}
  return {
    headers: {
      ...(actorUserId ? { 'x-actor-user-id': actorUserId } : {}),
      ...(actorPermissions
        ? { 'x-actor-permissions': actorPermissions.join(',') }
        : {}),
    },
  }
}

const organization = (organizationId: string) =>
  `/v1/organizations/${encodeURIComponent(organizationId)}`

const root = (organizationId: string) =>
  `${organization(organizationId)}/list-views`

const withQuery = (
  path: string,
  params: Record<string, string | undefined>
): string => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params))
    if (value !== undefined) search.set(key, value)
  const query = search.toString()
  return query ? `${path}?${query}` : path
}

export function createListViewsResource(runtime: Runtime) {
  return {
    list(
      organizationId: string,
      query: { resource: string; projectId?: string } & ListViewRequestOptions
    ) {
      const { signal, actorUserId, actorPermissions, ...params } = query
      return request(
        runtime,
        {
          method: 'GET',
          path: withQuery(root(organizationId), params),
          signal,
          ...actorHeaders({ actorUserId, actorPermissions }),
        },
        listViewListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateListView,
      options: ListViewRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          signal: options.signal,
          ...actorHeaders(options),
        },
        listViewSchema
      )
    },
    retrieve(
      organizationId: string,
      viewId: string,
      options: ListViewRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(viewId)}`,
          signal: options.signal,
          ...actorHeaders(options),
        },
        listViewSchema
      )
    },
    update(
      organizationId: string,
      viewId: string,
      input: UpdateListView,
      options: ListViewRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/${encodeURIComponent(viewId)}`,
          body: input,
          signal: options.signal,
          ...actorHeaders(options),
        },
        listViewSchema
      )
    },
    duplicate(
      organizationId: string,
      viewId: string,
      input: { name?: string } = {},
      options: ListViewRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(viewId)}/duplicate`,
          body: input,
          signal: options.signal,
          ...actorHeaders(options),
        },
        listViewSchema
      )
    },
    delete(
      organizationId: string,
      viewId: string,
      options: ListViewRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/${encodeURIComponent(viewId)}`,
          signal: options.signal,
          ...actorHeaders(options),
        },
        deletedSchema
      )
    },
    /** Counts for a list's standard views, or per group value. */
    counts(
      organizationId: string,
      resource: ListViewResourceKey,
      params: ResourceViewCountsParams = {},
      options: ListViewRequestOptions = {}
    ) {
      const { view, filter } = encodeResourceViewQuery(params)
      return request(
        runtime,
        {
          method: 'GET',
          path: withQuery(
            `${organization(organizationId)}/${LIST_VIEW_PATHS[resource]}/counts`,
            {
              view,
              filter,
              q: params.q,
              views: params.views?.length ? params.views.join(',') : undefined,
              group: params.group,
            }
          ),
          signal: options.signal,
          ...actorHeaders(options),
        },
        resourceCountsSchema
      )
    },
    /** Searches the records a relation filter can name. */
    options(
      organizationId: string,
      params: ViewOptionsParams,
      options: ListViewRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: withQuery(`${root(organizationId)}/options`, {
            record: params.record,
            q: params.q || undefined,
            cursor: params.cursor,
            ids: params.ids?.length ? params.ids.join(',') : undefined,
          }),
          signal: options.signal,
          ...actorHeaders(options),
        },
        viewOptionsSchema
      )
    },
    /** The fields a list can be filtered on, with this organization's options. */
    fields(
      organizationId: string,
      resource: ListViewResourceKey,
      options: ListViewRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${organization(organizationId)}/${LIST_VIEW_PATHS[resource]}/view-fields`,
          signal: options.signal,
          ...actorHeaders(options),
        },
        resourceViewFieldsSchema
      )
    },
  }
}
