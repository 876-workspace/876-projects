import type { ActivityFilter } from '@876/projects/activity-kinds'
import type { DeliveryEvent } from '@876/projects/contracts'

import * as eventRepository from './delivery.event-repository.js'

export function listExecutionStageEvents(
  ...args: Parameters<typeof eventRepository.listExecutionStageEvents>
) {
  return eventRepository.listExecutionStageEvents(...args)
}

export function countExecutionStageEvents(
  ...args: Parameters<typeof eventRepository.countExecutionStageEvents>
) {
  return eventRepository.countExecutionStageEvents(...args)
}
import {
  resolveEnabledTenant,
  resolveRun,
  type ServiceResult,
} from './delivery.service.js'
import { serializeDeliveryEvent } from './delivery.event-write.js'

export async function listRunActivity(
  organizationId: string,
  runId: string,
  query: {
    limit: number
    startingAfter?: string
    kind?: ActivityFilter
    actor?: string
  }
): Promise<
  ServiceResult<{ items: DeliveryEvent[]; hasMore: boolean; totalCount: null }>
> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error !== null) return run
  const rows = await eventRepository.listEventsByRun(
    tenant.data.id,
    run.data.id,
    query
  )
  return {
    data: {
      items: rows.slice(0, query.limit).map(serializeDeliveryEvent),
      hasMore: rows.length > query.limit,
      totalCount: null,
    },
    error: null,
  }
}
