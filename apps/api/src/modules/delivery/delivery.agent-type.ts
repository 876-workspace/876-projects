import {
  agentTypeForBriefKind,
  agentTypesPreferenceSchema,
  resolveAgentType,
  type AgentTypeDefinition,
} from '@876/projects/agent-types'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from './delivery.service.js'
import { resolveForProject } from '../preferences/index.js'

export const AGENT_TYPES_PREFERENCE_KEY = 'delegation.agentTypes'

/**
 * The agent type of a new delegation: the one named, else the Brief's kind,
 * else an implementer. Custom types come from the project's
 * `delegation.agentTypes`; an unknown name is refused with the list.
 */
export async function resolveDelegationType(
  organizationId: string,
  projectId: string | undefined,
  requested: {
    name?: string | null
    briefKind?: string | null
    independent: boolean
  }
): Promise<ServiceResult<AgentTypeDefinition>> {
  const name = requested.independent
    ? 'orchestrator'
    : (requested.name ?? agentTypeForBriefKind(requested.briefKind))
  const [stored] = await resolveForProject(organizationId, projectId, [
    AGENT_TYPES_PREFERENCE_KEY,
  ])
  const preference = agentTypesPreferenceSchema.safeParse(stored?.value ?? {})
  const resolved = resolveAgentType(
    name,
    preference.success ? preference.data : null
  )
  if ('error' in resolved)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: resolved.error,
      }),
    }
  return { data: resolved.type, error: null }
}
