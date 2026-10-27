import type { McpServer, RegisteredTool } from '@modelcontextprotocol/server'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import { DEFAULT_FEATURES, toolFeatureEnabled } from './feature-policy.js'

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
    onFeatures?: (update: (features: AgentFeatures) => void) => void
    features?: AgentFeatures
  }
): McpServer {
  let features = dynamic?.features ?? DEFAULT_FEATURES
  const registered: {
    name: string
    tool: RegisteredTool
    allowed: (profile: ProjectsMcpProfile) => boolean
  }[] = []
  const refresh = () => {
    for (const { name, tool, allowed } of registered) {
      const enabled = allowed(profile) && toolFeatureEnabled(name, features)
      if (tool.enabled !== enabled) tool.update({ enabled })
    }
  }
  dynamic?.onChange((next) => {
    profile = next
    refresh()
  })
  dynamic?.onFeatures?.((next) => {
    features = next
    refresh()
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
          if (allowed(profile) && toolFeatureEnabled(name, features))
            return register(name, definition, ...rest)
          return
        }
        const tool = register(name, definition, ...rest) as RegisteredTool
        if (!allowed(profile) || !toolFeatureEnabled(name, features))
          tool.disable()
        registered.push({ name, tool, allowed })
        return tool
      }
    },
  })
}
