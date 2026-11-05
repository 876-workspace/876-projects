import {
  reactionListSchema,
  reactionToggleResultSchema,
  type ListReactionsQuery,
  type ToggleReactionInput,
} from '../reactions.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/reactions`
}

export function createReactionsResource(runtime: Runtime) {
  return {
    /** Adds or removes the caller's reaction. Idempotent when `active` is set. */
    toggle(
      organizationId: string,
      input: ToggleReactionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/toggle`,
          body: input,
          signal: options.signal,
        },
        reactionToggleResultSchema
      )
    },
    list(
      organizationId: string,
      query: ListReactionsQuery & RequestOptions
    ) {
      const { signal, ...params } = query
      const search = new URLSearchParams({
        subjectType: params.subjectType,
        subjectId: params.subjectId,
      })
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}?${search.toString()}`,
          signal,
        },
        reactionListSchema
      )
    },
  }
}
