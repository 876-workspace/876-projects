import {
  agentConfigurationSchema,
  agentRoutingPolicySchema,
  resolvedAgentRoutingSchema,
  type AgentRoutingPolicyInput,
} from '../agent-configuration.js'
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
    routing(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/agent-routing`,
          signal: options.signal,
        },
        resolvedAgentRoutingSchema
      )
    },
    updateRouting(
      organizationId: string,
      policy: AgentRoutingPolicyInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/agent-routing`,
          body: policy,
          signal: options.signal,
        },
        agentRoutingPolicySchema
      )
    },
  }
}
