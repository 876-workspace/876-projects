import {
  agentTypesPreferenceSchema,
  type AgentTypesPreference,
} from '@876/projects/agent-types'
import {
  DELEGATION_RULE_KEYS,
  delegationRulesFromPreferences,
  type DelegationRules,
} from '@876/projects/delegation-policy'
import { getError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import { resolveForProject } from '../preferences/index.js'
import type { ServiceResult } from './delivery.service.js'

const AGENT_TYPES_KEY = 'delegation.agentTypes'

const log = getLogger('delivery-launch-settings')

export type LaunchSettings = {
  rules: DelegationRules
  agentTypes: AgentTypesPreference
}

/**
 * The rules and agent types that a launch has to follow. A launch never goes
 * on without them: a failed read is a temporary refusal.
 */
export async function readLaunchSettings(
  organizationId: string,
  projectId: string | undefined
): Promise<ServiceResult<LaunchSettings>> {
  const settings = await resolveForProject(organizationId, projectId, [
    ...DELEGATION_RULE_KEYS,
    AGENT_TYPES_KEY,
  ])
  if (settings.error !== null) return unavailable()

  const rules = delegationRulesFromPreferences(settings.data)
  const agentTypes = agentTypesPreferenceSchema.safeParse(
    settings.data.find((item) => item.key === AGENT_TYPES_KEY)?.value ?? {}
  )
  if (!rules || !agentTypes.success) {
    log.warn({ organizationId, projectId }, 'launch_settings_malformed')
    return unavailable()
  }

  return { data: { rules, agentTypes: agentTypes.data }, error: null }
}

function unavailable() {
  return { data: null, error: getError('projects/launch-rules-unavailable') }
}
