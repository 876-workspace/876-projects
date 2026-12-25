import {
  encodeResourceViewQuery,
  SavedViewConflictError,
  type ListView,
  type ListViewResourceKey,
  type ResourceCounts,
  type ResourceViewCountsParams,
  type ResourceViewFields,
  type ResourceViewListParams,
} from '@876/projects/list-views'
import type { ViewRecordKind } from '@876/projects/views'

import type { SavedViewsApi } from '@/lib/views/saved-view-hooks'
import type { ClientResult } from '@/types/client'

import { request } from './request'

const ROOT = '/api/list-views'

function withQuery(path: string, params: Record<string, string | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params))
    if (value !== undefined) search.set(key, value)
  return `${path}?${search}`
}

/** `useSavedViews` works with thrown errors; a conflict carries the newer view. */
async function unwrap<T>(call: Promise<ClientResult<T>>): Promise<T> {
  const result = await call
  if (!result.error) return result.data
  const details = result.error.details as { current?: ListView } | undefined
  if (result.error.code === 'projects/list-view-conflict' && details?.current)
    throw new SavedViewConflictError(details.current)
  throw new Error(result.error.message)
}

const send = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})
const viewPath = (id: string) => `${ROOT}/${encodeURIComponent(id)}`

/** Saved views of one list, and of one project when `projectId` is given. */
export function createSavedViewsApi(projectId?: string): SavedViewsApi {
  return {
    list: (resource) =>
      unwrap(request<ListView[]>(withQuery(ROOT, { resource, projectId }))),
    create: (input) => unwrap(request<ListView>(ROOT, send('POST', input))),
    update: (id, input) =>
      unwrap(request<ListView>(viewPath(id), send('PATCH', input))),
    duplicate: (id, input = {}) =>
      unwrap(
        request<ListView>(`${viewPath(id)}/duplicate`, send('POST', input))
      ),
    remove: async (id) => {
      await unwrap(request<unknown>(viewPath(id), send('DELETE')))
    },
  }
}

/** One page of a list: the view, search and the cursor. */
export type ViewListParams = ResourceViewListParams & {
  q?: string
  limit?: number
  startingAfter?: string
  endingBefore?: string
  /** Reads these rows again as they are now, whatever the view asks for. */
  ids?: readonly string[]
}

/** One page of the records a relation filter can name. */
export type ViewOptionsPage = {
  options: { value: string; label: string }[]
  nextCursor: string | null
}

/** The calls a list on views needs: its rows, counts, fields and options. */
export type ListViewApi = {
  list: <T>(
    params: ViewListParams,
    init?: { signal?: AbortSignal }
  ) => Promise<ClientResult<T>>
  counts: (
    params: ResourceViewCountsParams
  ) => Promise<ClientResult<ResourceCounts>>
  fields: () => Promise<ClientResult<ResourceViewFields>>
  options: (params: {
    record: ViewRecordKind | 'team'
    q?: string
    cursor?: string
    ids?: readonly string[]
    projectId?: string
  }) => Promise<ClientResult<ViewOptionsPage>>
}

/**
 * Connects one list to the server. `scope` adds a fixed parent, such as the
 * project whose issues are listed; `rowsPath` is for a list whose rows need
 * more than the API's own.
 */
export function createListViewApi(
  resource: ListViewResourceKey,
  scope: Record<string, string> = {},
  rowsPath = `${ROOT}/rows`
): ListViewApi {
  return {
    list: (params, init) =>
      request(
        withQuery(rowsPath, {
          ...encodeResourceViewQuery(params),
          q: params.q,
          limit: params.limit?.toString(),
          starting_after: params.startingAfter,
          ending_before: params.endingBefore,
          ids: params.ids?.join(','),
          ...scope,
          resource,
        }),
        init
      ),
    counts: (params) =>
      request(
        withQuery(`${ROOT}/counts`, {
          ...encodeResourceViewQuery(params),
          q: params.q,
          views: params.views?.length ? params.views.join(',') : undefined,
          group: params.group,
          ...scope,
          resource,
        })
      ),
    fields: () => request(withQuery(`${ROOT}/fields`, { ...scope, resource })),
    options: (params) =>
      request(
        withQuery(`${ROOT}/options`, {
          ...scope,
          resource,
          record: params.record,
          q: params.q || undefined,
          cursor: params.cursor,
          ids: params.ids?.length ? params.ids.join(',') : undefined,
          projectId: params.projectId,
        })
      ),
  }
}
