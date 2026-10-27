import type { AgentFeatures } from '@876/projects/agent-configuration'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { DEFAULT_FEATURES } from './feature-policy.js'

const TTL_MS = 60_000

/** A connection-local cache; credentials and identity never cross connections. */
export function createFeatureCache(
  client: ProjectsOperatorClient,
  organizationId: string
) {
  let features = DEFAULT_FEATURES
  let expires = 0
  let pending: Promise<AgentFeatures> | undefined
  let warned = false

  return {
    async read(): Promise<AgentFeatures> {
      if (Date.now() < expires) return features
      if (pending) return pending
      pending = (async () => {
        try {
          const result = await client.agentConfiguration.retrieve(
            organizationId,
            {
              signal: AbortSignal.timeout(3000),
            }
          )
          if (result.error) throw new Error(result.error.message)
          features = result.data.features
        } catch {
          features = DEFAULT_FEATURES
          if (!warned) {
            console.error(
              '[876 Projects MCP] Agent configuration unavailable; using feature defaults.'
            )
            warned = true
          }
        }
        expires = Date.now() + TTL_MS
        return features
      })()
      try {
        return await pending
      } finally {
        pending = undefined
      }
    },
  }
}
