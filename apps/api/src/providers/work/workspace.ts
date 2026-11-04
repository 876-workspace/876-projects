import { workRequest } from './request.js'
import type { WorkRuntime } from './runtime.js'
import { workTenantSchema } from '@876/projects/shared/work/types'
import type { WorkIntegrationScope } from '@876/projects/shared/work/integration-scopes'

export function createWorkWorkspaceClient(runtime: WorkRuntime) {
  return {
    ensure(
      organizationId: string,
      connection?: { appId: string; scopes: readonly WorkIntegrationScope[] }
    ) {
      return workRequest(
        runtime,
        {
          method: 'POST',
          path: '/v1/tenants',
          body: connection
            ? {
                organizationId,
                appId: connection.appId,
                scopes: [...connection.scopes],
              }
            : { organizationId },
        },
        workTenantSchema
      )
    },
  }
}
