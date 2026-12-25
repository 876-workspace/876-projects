import { appendActivityFilter } from '../activity-kinds.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  activityFeedSchema,
  type ListActivityQuery,
  type RequestOptions,
} from '../types.js'

function root(organizationId: string, projectId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/activity`
}

function toQueryString(params: ListActivityQuery): string {
  const search = new URLSearchParams()
  if (typeof params.limit === 'number') search.set('limit', String(params.limit))
  if (params.cursor) search.set('cursor', params.cursor)
  appendActivityFilter(search, params)
  const query = search.toString()
  return query ? `?${query}` : ''
}

export function createActivityResource(runtime: Runtime) {
  return {
    /** History across every project the caller can read, newest first. */
    listWorkspaceActivity(
      organizationId: string,
      query: ListActivityQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/projects/activity${toQueryString(params)}`,
          signal,
        },
        activityFeedSchema
      )
    },
    listProjectActivity(
      organizationId: string,
      projectId: string,
      query: ListActivityQuery & RequestOptions = {}
    ) {
      const { signal, ...params } = query
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId, projectId)}${toQueryString(params)}`,
          signal,
        },
        activityFeedSchema
      )
    },
  }
}
