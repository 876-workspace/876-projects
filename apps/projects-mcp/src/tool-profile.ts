import type { McpServer } from '@modelcontextprotocol/server'

import {
  minimalPolicyTools,
  orchestratorPolicyExtras,
  workerPolicyTools,
} from './tool-policy'

export type ProjectsMcpProfile =
  'full' | 'worker' | 'orchestrator' | 'minimal' | 'reader'

/**
 * Profile tool sets, derived from the canonical MCP_TOOL_POLICY registry so
 * presentation, capability mapping, and authorization tests cannot drift.
 * The worker surface excludes arbitrary execution creation and canonical
 * shared knowledge mutations; workers delegate children of their own
 * execution instead. The minimal surface is the context-constrained worker
 * subset: bootstrap, act, verify, and minimal re-reads.
 */
export const WORKER_TOOLS = new Set(workerPolicyTools())

export const ORCHESTRATOR_EXTRAS = new Set(orchestratorPolicyExtras())

export const MINIMAL_WORKER_TOOLS = new Set(minimalPolicyTools())

/** Filter registration so unused tool schemas never reach a worker's context. */
export function forToolProfile(
  server: McpServer,
  profile: ProjectsMcpProfile
): McpServer {
  if (profile === 'full') return server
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
          profile === 'reader'
            ? definition.annotations?.readOnlyHint === true
            : profile === 'minimal'
              ? MINIMAL_WORKER_TOOLS.has(name)
              : WORKER_TOOLS.has(name) ||
                (profile === 'orchestrator' && ORCHESTRATOR_EXTRAS.has(name))
        if (allowed) return register(name, definition, ...rest)
      }
    },
  })
}
