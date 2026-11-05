import {
  reactionListSchema,
  reactionToggleResultSchema,
  type ListReactionsQuery,
  type ToggleReactionInput,
} from '../reactions.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { ActorRequestOptions } from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/reactions`
}

function actorHeaders(options: ActorRequestOptions) {
  return options.actorUserId
    ? { 'x-actor-user-id': options.actorUserId }
    : undefined
}

export function createReactionsResource(runtime: Runtime) {
  return {
    /** Adds or removes the caller's reaction. Idempotent when `active` is set. */
    toggle(
      organizationId: string,
      input: ToggleReactionInput,
      options: ActorRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/toggle`,
          body: input,
          signal: options.signal,
          headers: actorHeaders(options),
        },
        reactionToggleResultSchema
      )
    },
    list(
      organizationId: string,
      query: ListReactionsQuery & ActorRequestOptions
    ) {
      const { signal, actorUserId, ...params } = query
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
          headers: actorHeaders({ actorUserId }),
        },
        reactionListSchema
      )
    },
  }
}
