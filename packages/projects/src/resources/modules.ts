import { request } from '../request'
import type { Runtime } from '../runtime'
import type { RequestOptions } from '../types'
import { projectModuleStateListSchema, projectModuleStateSchema } from '../types/modules'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/modules`
}

export function createModulesResource(runtime: Runtime) {
  return {
    list(organizationId: string, options: RequestOptions = {}) {
      return request(runtime, { method: 'GET', path: root(organizationId), agentSessionId: options.agentSessionId, signal: options.signal }, projectModuleStateListSchema)
    },
    update(organizationId: string, module: string, input: { isEnabled: boolean }, options: RequestOptions & { actorUserId?: string } = {}) {
      return request(runtime, { method: 'PATCH', path: `${root(organizationId)}/${encodeURIComponent(module)}`, body: input, agentSessionId: options.agentSessionId, signal: options.signal, headers: options.actorUserId ? { 'x-actor-user-id': options.actorUserId } : undefined }, projectModuleStateSchema)
    },
  }
}
