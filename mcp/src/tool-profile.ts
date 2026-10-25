import type { McpServer } from '@modelcontextprotocol/server'

import {
  agentPolicyTools,
  minimalPolicyTools,
  orchestratorPolicyExtras,
  workerPolicyTools,
} from './tool-policy.js'

export type ProjectsMcpProfile =
  'agent' | 'full' | 'worker' | 'orchestrator' | 'minimal' | 'reader'

/** Reduced surfaces derive from the authorization registry. */
export const AGENT_TOOLS = new Set(agentPolicyTools())
export const WORKER_TOOLS = new Set(workerPolicyTools())

export const ORCHESTRATOR_EXTRAS = new Set(orchestratorPolicyExtras())

export const MINIMAL_WORKER_TOOLS = new Set(minimalPolicyTools())

/** Filter registration so unused tool schemas never reach a worker's context. */
export function forToolProfile(
  server: McpServer,
  profile: ProjectsMcpProfile
): McpServer {
  return new Proxy(server, {
    get(target, property, receiver) {
      if (property !== 'registerTool')
        return Reflect.get(target, property, receiver)
      const register = target.registerTool.bind(target) as (
        ...args: unknown[]
      ) => unknown
      return (
        name: string,
        definition: { annotations?: { readOnlyHint?: boolean } },
        ...rest: unknown[]
      ) => {
        const allowed =
          profile === 'full'
            ? true
            : profile === 'agent'
              ? AGENT_TOOLS.has(name)
              : profile === 'worker'
                ? WORKER_TOOLS.has(name)
                : profile === 'reader'
                  ? definition.annotations?.readOnlyHint === true
                  : profile === 'minimal'
                    ? MINIMAL_WORKER_TOOLS.has(name)
                    : WORKER_TOOLS.has(name) ||
                      (profile === 'orchestrator' &&
                        ORCHESTRATOR_EXTRAS.has(name))
        if (allowed) return register(name, definition, ...rest)
      }
    },
  })
}
