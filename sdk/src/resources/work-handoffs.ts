import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import {
  issuedWorkHandoffSchema,
  workHandoffListSchema,
  workHandoffSchema,
  type CreateWorkHandoffInput,
  type ListWorkHandoffsQuery,
  type ReplaceWorkHandoffKeyInput,
} from '../work-handoffs.js'

export function createWorkHandoffsResource(
  runtime: Runtime,
  base: (organizationId: string) => string
) {
  const collection = (organizationId: string) =>
    `${base(organizationId)}/work-handoffs`
  const one = (organizationId: string, handoffId: string) =>
    `${collection(organizationId)}/${encodeURIComponent(handoffId)}`
  return {
    /** Hands Briefs to a cloud agent. The answer holds the key once. */
    create(
      organizationId: string,
      input: CreateWorkHandoffInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: collection(organizationId),
          body: input,
          signal: options.signal,
        },
        issuedWorkHandoffSchema
      )
    },
    list(
      organizationId: string,
      query: ListWorkHandoffsQuery & RequestOptions = {}
    ) {
      const { signal, ...filters } = query
      return request(
        runtime,
        {
          method: 'GET',
          path: collection(organizationId),
          query: filters,
          signal,
        },
        workHandoffListSchema
      )
    },
    retrieve(
      organizationId: string,
      handoffId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: one(organizationId, handoffId),
          signal: options.signal,
        },
        workHandoffSchema
      )
    },
    /** Issues a new key; the old one stops working at once. */
    replaceKey(
      organizationId: string,
      handoffId: string,
      input: ReplaceWorkHandoffKeyInput = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${one(organizationId, handoffId)}/key`,
          body: input,
          signal: options.signal,
        },
        issuedWorkHandoffSchema
      )
    },
    /** Stops the key and keeps the handoff open. */
    revokeKey(
      organizationId: string,
      handoffId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${one(organizationId, handoffId)}/key/revoke`,
          body: {},
          signal: options.signal,
        },
        workHandoffSchema
      )
    },
    /** Releases the unfinished Briefs so they can go to another agent. */
    close(
      organizationId: string,
      handoffId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${one(organizationId, handoffId)}/close`,
          body: {},
          signal: options.signal,
        },
        workHandoffSchema
      )
    },
  }
}
