import type { McpServer } from '@modelcontextprotocol/server'

import {
  agentPolicyTools,
  minimalPolicyTools,
  orchestratorPolicyExtras,
  workerPolicyTools,
} from './tool-policy'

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
        if (
          (name === 'milestone_get' || name === 'milestones_list') &&
          profile !== 'worker' &&
          profile !== 'minimal'
        ) {
          register(
            name === 'milestone_get' ? 'goal_get' : 'goals_list',
            {
              ...definition,
              description:
                name === 'milestone_get'
                  ? 'Get a Goal with its current details and progress.'
                  : 'List Goals for a project with their current progress.',
            },
            ...rest
          )
          if (profile === 'agent') return
        }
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
