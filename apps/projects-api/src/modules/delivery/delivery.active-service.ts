import {
  activeDeliveryWorkSchema,
  type ActiveDeliveryWork,
} from '@876/projects/contracts'
import type { ListPayload, ServiceResult } from '../../http/result.js'
import * as repository from './delivery.active-repository.js'
import { addExecutionPresence } from './delivery.presence.js'
import {
  listActiveWorkQuerySchema,
  type ListActiveWorkQuery,
} from './delivery.schemas.js'
import { resolveEnabledTenant } from './delivery.service.js'

export async function listActiveWork(
  organizationId: string,
  input: ListActiveWorkQuery
): Promise<ServiceResult<ListPayload<ActiveDeliveryWork>>> {
  const query = listActiveWorkQuerySchema.parse(input)
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const rows = await repository.listActiveWork(tenant.data.id, query)
  const now = Math.floor(Date.now() / 1000)
  return {
    data: {
      items: rows
        .slice(0, query.limit)
        .map((row) =>
          addExecutionPresence(activeDeliveryWorkSchema.parse(row.item), now)
        ),
      hasMore: rows.length > query.limit,
      totalCount: null,
    },
    error: null,
  }
}
