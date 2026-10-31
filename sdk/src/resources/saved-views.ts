import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  savedViewListSchema,
  savedViewSchema,
  type CreateSavedViewInput,
  type ListSavedViewsQuery,
  type UpdateSavedViewInput,
} from '../coordination.js'
import { deletedSchema, type RequestOptions } from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/views`
}

function toQueryString(params: ListSavedViewsQuery): string {
  const search = new URLSearchParams()
  if (params.subjectType) search.set('subjectType', params.subjectType)
  if (params.scopeType) search.set('scopeType', params.scopeType)
  if (params.scopeId) search.set('scopeId', params.scopeId)
  const query = search.toString()
  return query ? `?${query}` : ''
}

export function createSavedViewsResource(runtime: Runtime) {
  return {
    list(
      organizationId: string,
      query: ListSavedViewsQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}${toQueryString(params)}`,
          signal,
        },
        savedViewListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateSavedViewInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          signal: options.signal,
        },
        savedViewSchema
      )
    },
    retrieve(
      organizationId: string,
      viewId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(viewId)}`,
          signal: options.signal,
        },
        savedViewSchema
      )
    },
    update(
      organizationId: string,
      viewId: string,
      input: UpdateSavedViewInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/${encodeURIComponent(viewId)}`,
          body: input,
          signal: options.signal,
        },
        savedViewSchema
      )
    },
    delete(
      organizationId: string,
      viewId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/${encodeURIComponent(viewId)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
  }
}
