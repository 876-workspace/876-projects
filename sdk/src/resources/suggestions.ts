import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  nextIssueSuggestionsSchema,
  type NextIssuesQuery,
} from '../suggestions.js'
import type { RequestOptions } from '../types.js'

export function createSuggestionsResource(runtime: Runtime) {
  return {
    /** Ready Issues that unblock the most work. Reads only. */
    nextIssues(
      organizationId: string,
      query: NextIssuesQuery,
      options: RequestOptions = {}
    ) {
      const search = new URLSearchParams({ scope: query.scope, id: query.id })
      if (query.limit !== undefined) search.set('limit', String(query.limit))
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/suggestions/next-issues?${search.toString()}`,
          signal: options.signal,
        },
        nextIssueSuggestionsSchema
      )
    },
  }
}
