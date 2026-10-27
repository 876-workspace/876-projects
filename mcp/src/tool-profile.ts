import type { McpServer, RegisteredTool } from '@modelcontextprotocol/server'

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
  profile: ProjectsMcpProfile,
  dynamic?: {
    onChange: (update: (profile: ProjectsMcpProfile) => void) => void
  }
): McpServer {
  const registered: {
    tool: RegisteredTool
    allowed: (profile: ProjectsMcpProfile) => boolean
  }[] = []
  dynamic?.onChange((next) => {
    profile = next
    for (const { tool, allowed } of registered) {
      const enabled = allowed(profile)
      if (tool.enabled !== enabled) tool.update({ enabled })
    }
  })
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
        const allowed = (profile: ProjectsMcpProfile) =>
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
        if (!dynamic) {
          if (allowed(profile)) return register(name, definition, ...rest)
          return
        }
        const tool = register(name, definition, ...rest) as RegisteredTool
        if (!allowed(profile)) tool.disable()
        registered.push({ tool, allowed })
        return tool
      }
    },
  })
}
