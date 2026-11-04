import type {
  AgentConfiguration,
  AgentFeatures,
} from '@876/projects/agent-configuration'

export type AgentConfigurationContext = Omit<AgentConfiguration, 'features'>
export type AgentFeatureResolver = (
  context: AgentConfigurationContext
) => Promise<Partial<AgentFeatures>>

const defaults: AgentFeatures = {
  liveSessions: true,
  goals: true,
  cycles: true,
  timeTracking: true,
  captures: true,
  transcriptCapture: false,
}

/** Core will supply feature values through this bounded resolver. */
export async function readAgentConfiguration(
  context: AgentConfigurationContext,
  resolveFeatures: AgentFeatureResolver = async () => ({})
): Promise<AgentConfiguration> {
  return {
    ...context,
    features: { ...defaults, ...(await resolveFeatures(context)) },
  }
}
