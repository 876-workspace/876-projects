import {
  workResourceWorkSchema,
  type WorkResourceWorkFilter,
} from '@876/projects/shared/work/resource-work'
import { workRequest } from '../request.js'
import type { WorkRuntime } from '../runtime.js'

export function createResourceWorkResource(runtime: WorkRuntime) {
  return {
    retrieve(organizationId: string, filter: WorkResourceWorkFilter) {
      const params = new URLSearchParams({
        from: String(filter.from),
        to: String(filter.to),
        context_service: filter.context.service,
        context_resource: filter.context.resource,
        context_id: filter.context.externalId,
      })

      return workRequest(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(
            organizationId
          )}/resource-work?${params}`,
        },
        workResourceWorkSchema
      )
    },
  }
}
