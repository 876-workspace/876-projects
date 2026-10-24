import { request } from '../request'
import type { Runtime } from '../runtime'
import type { RequestOptions } from '../types'
import {
  executionItemsPageSchema,
  executionTimelineSchema,
  executionTurnSchema,
  observerStatusSchema,
  runtimeObserverCredentialSchema,
  taskRollupListSchema,
  type TimelineQuery,
  type RuntimeObserverRegistration,
} from '../runtime-contracts'
import { z } from 'zod'

const base = (organizationId: string) =>
  `/v1/organizations/${encodeURIComponent(organizationId)}/runtime`

function timelineSuffix(query: TimelineQuery): string {
  const params = new URLSearchParams()
  if (query.turnId) params.set('turnId', query.turnId)
  if (query.kinds && query.kinds.length > 0)
    params.set('kinds', query.kinds.join(','))
  if (query.limit !== undefined) params.set('limit', String(query.limit))
  if (query.cursor) params.set('cursor', query.cursor)
  return params.size ? `?${params}` : ''
}

export function createRuntimeResource(runtime: Runtime) {
  return {
    mintObserverCredential(
      organizationId: string,
      observerId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/observers/${encodeURIComponent(observerId)}/credentials`,
          body: { ttlSeconds: 24 * 3600 },
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        runtimeObserverCredentialSchema
      )
    },
    revokeObserverCredential(
      organizationId: string,
      credentialId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/observer-credentials/${encodeURIComponent(credentialId)}/revoke`,
          body: {},
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        z.object({ revoked: z.boolean() })
      )
    },
    registerObserver(
      organizationId: string,
      input: RuntimeObserverRegistration,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/observers`,
          body: input,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        observerStatusSchema.shape.observer.unwrap()
      )
    },
    timeline(
      organizationId: string,
      executionId: string,
      query: TimelineQuery = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/timeline${timelineSuffix(query)}`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        executionTimelineSchema
      )
    },
    turns(
      organizationId: string,
      executionId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/turns`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        z.array(executionTurnSchema)
      )
    },
    items(
      organizationId: string,
      executionId: string,
      query: TimelineQuery = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/items${timelineSuffix(query)}`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        executionItemsPageSchema
      )
    },
    observer(
      organizationId: string,
      executionId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/observer`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        observerStatusSchema
      )
    },
    taskRollups(
      organizationId: string,
      runId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/runs/${encodeURIComponent(runId)}/task-rollups`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        taskRollupListSchema
      )
    },
  }
}

export type RuntimeResource = ReturnType<typeof createRuntimeResource>
