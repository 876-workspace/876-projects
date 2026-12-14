import {
  directoryMembersListSchema,
  type DirectoryMembersQuery,
} from '../project-directory.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'

export function createMembersResource(runtime: Runtime) {
  return {
    list(
      organizationId: string,
      query: DirectoryMembersQuery = {},
      options: RequestOptions = {}
    ) {
      const params = new URLSearchParams()
      if (query.project) params.set('project', query.project)
      if (query.q) params.set('q', query.q)
      if (query.limit !== undefined) params.set('limit', String(query.limit))
      if (query.startingAfter) params.set('startingAfter', query.startingAfter)
      const search = params.toString()
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/members${search ? `?${search}` : ''}`,
          signal: options.signal,
        },
        directoryMembersListSchema
      )
    },
  }
}
