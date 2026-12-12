import { homeDashboardSchema, type HomeDashboardQuery } from '../home-dashboard.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/home-dashboard`
}

export function createHomeDashboardResource(runtime: Runtime) {
  return {
    retrieve(
      organizationId: string,
      query: HomeDashboardQuery,
      options: RequestOptions = {}
    ) {
      const params = new URLSearchParams({
        assigneeUserId: query.assigneeUserId,
        includeDelivery: String(query.includeDelivery),
      })
      if (query.completedScope) params.set('completedScope', query.completedScope)
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}?${params}`,
          signal: options.signal,
        },
        homeDashboardSchema
      )
    },
  }
}
