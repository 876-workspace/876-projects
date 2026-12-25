import type { ZodType } from 'zod'

import {
  encodeResourceViewQuery,
  LIST_VIEW_PATHS,
  listViewListSchema,
  listViewSchema,
  resourceCountsSchema,
  resourceViewFieldsSchema,
  viewOptionsSchema,
  type CreateListView,
  type ListScope,
  type ListViewResourceKey,
  type ResourceViewCountsParams,
  type ResourceViewPageParams,
  type UpdateListView,
  type ViewOptionsParams,
} from '../list-views.js'
import { LIST_ROW_SCHEMAS, type ListRows } from '../list-rows.js'
import { createListSchema } from '../list-schema.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import { deletedSchema } from '../types.js'
import { RESOURCE_VIEWS } from '../views/resources/index.js'
import { actorHeaders, type ListViewRequestOptions } from './actor-headers.js'

export type { ListViewRequestOptions }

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
      const {
        signal,
        actorUserId,
        actorPermissions,
        actorMembershipId,
        ...params
      } = query
      return request(
        runtime,
        {
          method: 'GET',
          path: withQuery(root(organizationId), params),
          signal,
          ...actorHeaders({
            actorUserId,
            actorPermissions,
            actorMembershipId,
          }),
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
    /** One page of a list's rows, with the names and totals its columns show. */
    rows<Key extends keyof ListRows>(
      organizationId: string,
      resource: Key,
      params: ResourceViewPageParams = {},
      options: ListViewRequestOptions = {}
    ) {
      const path = `${organization(organizationId)}/${LIST_VIEW_PATHS[resource]}`
      const {
        // The older list answers a request that names no view.
        view = `system:${RESOURCE_VIEWS[resource]!.defaultView}`,
        filter,
        sort,
      } = encodeResourceViewQuery(params)
      return request(
        runtime,
        {
          method: 'GET',
          path: withQuery(path, {
            ...params.scope,
            view,
            filter,
            sort,
            q: params.q,
            limit: params.limit?.toString(),
            starting_after: params.startingAfter,
            ending_before: params.endingBefore,
            ids: params.ids?.join(','),
          }),
          signal: options.signal,
          ...actorHeaders(options),
        },
        createListSchema<ZodType<ListRows[Key]>>(LIST_ROW_SCHEMAS[resource])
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
              ...params.scope,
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
    /** The fields a list can be filtered on, with the options of its scope. */
    fields(
      organizationId: string,
      resource: ListViewResourceKey,
      { scope, ...options }: { scope?: ListScope } & ListViewRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: withQuery(
            `${organization(organizationId)}/${LIST_VIEW_PATHS[resource]}/view-fields`,
            { ...scope }
          ),
          signal: options.signal,
          ...actorHeaders(options),
        },
        resourceViewFieldsSchema
      )
    },
  }
}
