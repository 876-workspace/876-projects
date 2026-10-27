import { agentConfigurationSchema } from '../agent-configuration.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'

export function createAgentConfigurationResource(runtime: Runtime) {
  return {
    retrieve(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/agent-configuration`,
          signal: options.signal,
        },
        agentConfigurationSchema
      )
    },
  }
}
