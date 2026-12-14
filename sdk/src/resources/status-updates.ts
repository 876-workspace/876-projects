import { statusUpdateFeedArticleSchema, statusUpdateFeedChangeSchema, statusUpdateFeedPageSchema, type StatusUpdateFeedChange, type StatusUpdateFeedQuery } from '../types/status-update-feed.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  statusUpdateCommentListSchema,
  statusUpdateCommentSchema,
  statusUpdateListSchema,
  statusUpdateSchema,
  updateDraftContextSchema,
  updateChangeFactsSchema,
  type CreateStatusUpdateCommentInput,
  type CreateStatusUpdateInput,
  type GetUpdateDraftContextQuery,
  type ListStatusUpdatesQuery,
  type UpdateStatusUpdateInput,
} from '../coordination.js'
import { deletedSchema, type RequestOptions } from '../types.js'

function root(organizationId: string, projectId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/updates`
}

function one(organizationId: string, projectId: string, updateId: string) {
  return `${root(organizationId, projectId)}/${encodeURIComponent(updateId)}`
}

function toQueryString(params: ListStatusUpdatesQuery): string {
  const search = new URLSearchParams()
  if (typeof params.limit === 'number')
    search.set('limit', String(params.limit))
  if (params.drafts) search.set('drafts', 'true')
  if (params.startingAfter) search.set('starting_after', params.startingAfter)
  const query = search.toString()
  return query ? `?${query}` : ''
}

export function createStatusUpdatesResource(runtime: Runtime) {
  const feedPath = (organizationId: string) => `/v1/organizations/${encodeURIComponent(organizationId)}/status-update-feed`
  return {
    feed(organizationId: string, query: Partial<StatusUpdateFeedQuery> = {}) {
      const search = new URLSearchParams()
      for (const [key, value] of Object.entries(query)) if (value !== undefined) search.set(key, String(value))
      const suffix = search.size ? `?${search}` : ''
      return request(runtime, { method: 'GET', path: feedPath(organizationId) + suffix }, statusUpdateFeedPageSchema)
    },
    feedArticle(organizationId: string, id: string) {
      return request(runtime, { method: 'GET', path: `${feedPath(organizationId)}/${encodeURIComponent(id)}` }, statusUpdateFeedArticleSchema)
    },
    setFeedFollowing(organizationId: string, input: StatusUpdateFeedChange) {
      return request(runtime, { method: 'PUT', path: `${feedPath(organizationId)}/following`, body: input }, statusUpdateFeedChangeSchema)
    },
    list(
      organizationId: string,
      projectId: string,
      query: ListStatusUpdatesQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}${toQueryString(params)}`,
          signal,
        },
        statusUpdateListSchema
      )
    },
    changePreview(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(runtime, {
        method: 'GET',
        path: `${root(organizationId, projectId)}/change-preview`,
        signal: options.signal,
      }, updateChangeFactsSchema)
    },
    draftContext(
      organizationId: string,
      projectId: string,
      query: GetUpdateDraftContextQuery & RequestOptions = {}
    ) {
      const { signal, since } = query
      const search = new URLSearchParams()
      if (typeof since === 'number') search.set('since', String(since))
      const suffix = search.toString() ? `?${search.toString()}` : ''
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}/draft-context${suffix}`,
          signal,
        },
        updateDraftContextSchema
      )
    },
    create(
      organizationId: string,
      projectId: string,
      input: CreateStatusUpdateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId, projectId),
          body: input,
          signal: options.signal,
        },
        statusUpdateSchema
      )
    },
    retrieve(
      organizationId: string,
      projectId: string,
      updateId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: one(organizationId, projectId, updateId),
          signal: options.signal,
        },
        statusUpdateSchema
      )
    },
    update(
      organizationId: string,
      projectId: string,
      updateId: string,
      input: UpdateStatusUpdateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: one(organizationId, projectId, updateId),
          body: input,
          signal: options.signal,
        },
        statusUpdateSchema
      )
    },
    delete(
      organizationId: string,
      projectId: string,
      updateId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: one(organizationId, projectId, updateId),
          signal: options.signal,
        },
        deletedSchema
      )
    },
    publish(
      organizationId: string,
      projectId: string,
      updateId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${one(organizationId, projectId, updateId)}/publish`,
          signal: options.signal,
        },
        statusUpdateSchema
      )
    },
    listComments(
      organizationId: string,
      projectId: string,
      updateId: string,
      query: ListStatusUpdatesQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      return request(
        runtime,
        {
          method: 'GET',
          path: `${one(organizationId, projectId, updateId)}/comments${toQueryString(params)}`,
          signal,
        },
        statusUpdateCommentListSchema
      )
    },
    createComment(
      organizationId: string,
      projectId: string,
      updateId: string,
      input: CreateStatusUpdateCommentInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${one(organizationId, projectId, updateId)}/comments`,
          body: input,
          signal: options.signal,
        },
        statusUpdateCommentSchema
      )
    },
    deleteComment(
      organizationId: string,
      projectId: string,
      updateId: string,
      commentId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${one(organizationId, projectId, updateId)}/comments/${encodeURIComponent(commentId)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
  }
}
