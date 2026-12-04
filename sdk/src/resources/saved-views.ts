import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  savedViewListSchema,
  savedViewSchema,
  type CreateSavedViewInput,
  type ListSavedViewsQuery,
  type UpdateSavedViewInput,
} from '../coordination.js'
import { deletedSchema, type ActorRequestOptions } from '../types.js'

/**
 * Service callers name the acting user and the permissions they hold. Without a
 * user, no report view is readable and no view can be created.
 */
export interface SavedViewRequestOptions extends ActorRequestOptions {
  actorPermissions?: readonly string[]
}

function actorHeaders({
  actorUserId,
  actorPermissions,
}: SavedViewRequestOptions) {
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
      query: ListSavedViewsQuery & SavedViewRequestOptions = {}
    ) {
      const { signal, actorUserId, actorPermissions, ...params } = query
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}${toQueryString(params)}`,
          signal,
          ...actorHeaders({ actorUserId, actorPermissions }),
        },
        savedViewListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateSavedViewInput,
      options: SavedViewRequestOptions = {}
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
        savedViewSchema
      )
    },
    retrieve(
      organizationId: string,
      viewId: string,
      options: SavedViewRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(viewId)}`,
          signal: options.signal,
          ...actorHeaders(options),
        },
        savedViewSchema
      )
    },
    update(
      organizationId: string,
      viewId: string,
      input: UpdateSavedViewInput,
      options: SavedViewRequestOptions = {}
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
        savedViewSchema
      )
    },
    delete(
      organizationId: string,
      viewId: string,
      options: SavedViewRequestOptions = {}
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
  }
}
