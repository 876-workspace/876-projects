import {
  agentTypeForBriefKind,
  resolveAgentType,
  type AgentTypeDefinition,
  type AgentTypesPreference,
} from '@876/projects/agent-types'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from './delivery.service.js'

/**
 * The agent type of a new delegation: the one named, else the Brief's kind,
 * else an implementer. Custom types come from the project's
 * `delegation.agentTypes`; an unknown name is refused with the list.
 */
export function resolveDelegationType(
  types: AgentTypesPreference,
  requested: {
    name?: string | null
    briefKind?: string | null
    independent: boolean
  }
): ServiceResult<AgentTypeDefinition> {
  const name = requested.independent
    ? 'orchestrator'
    : (requested.name ?? agentTypeForBriefKind(requested.briefKind))
  const resolved = resolveAgentType(name, types)
  if ('error' in resolved)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: resolved.error,
      }),
    }
  return { data: resolved.type, error: null }
}
