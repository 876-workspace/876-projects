import { homeDashboardSchema, type HomeDashboardQuery } from '../home-dashboard'
import { request } from '../request'
import type { Runtime } from '../runtime'
import type { RequestOptions } from '../types'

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
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}?${params}`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        homeDashboardSchema
      )
    },
  }
}
