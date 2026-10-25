import { workMyWorkSchema, type WorkMyWorkFilter } from '@876/projects/shared/work/my-work'
import { workRequest } from '../request.js'
import type { WorkRuntime } from '../runtime.js'

export function createMyWorkResource(runtime: WorkRuntime) {
  return {
    retrieve(organizationId: string, filter: WorkMyWorkFilter) {
      const params = new URLSearchParams({
        from: String(filter.from),
        to: String(filter.to),
      })
      if (filter.userId) params.set('user_id', filter.userId)

      return workRequest(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(
            organizationId
          )}/my-work?${params}`,
        },
        workMyWorkSchema
      )
    },
  }
}
