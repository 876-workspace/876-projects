import { createHash } from 'node:crypto'

import { cachedRead } from '@876/agent-runtime'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import { DEFAULT_FEATURES } from './feature-policy.js'
import { sharedLocalHome } from './service-credential.js'

/** A change to the agent configuration reaches a running server within this. */
export const AGENT_CONFIGURATION_TTL_MS = 5 * 60_000
/** After a failed read the defaults apply, and the server asks again. */
const RETRY_MS = 60_000

export type FeatureCacheShare = { homeDir: string; key: string }

/**
 * Lets MCP servers that hold the same credential share one read. The entry is
 * named by a hash, so identity never crosses credentials.
 */
export function featureCacheShare(
  config: Config
): FeatureCacheShare | undefined {
  const homeDir = sharedLocalHome()
  const secret = config.delegationToken ?? config.secretKey
  if (!homeDir || !secret || config.connectCredential) return undefined
  const identity = createHash('sha256')
    .update(`${config.apiUrl}\n${config.organizationId}\n${secret}`)
    .digest('hex')
  return { homeDir, key: `agent-configuration:${identity}` }
}

/** A connection-local cache; credentials and identity never cross connections. */
export function createFeatureCache(
  client: ProjectsOperatorClient,
  organizationId: string,
  share?: FeatureCacheShare
) {
  let features = DEFAULT_FEATURES
  let expires = 0
  let pending: Promise<AgentFeatures> | undefined
  let warned = false

  const retrieve = async (): Promise<AgentFeatures> => {
    const result = await client.agentConfiguration.retrieve(organizationId, {
      signal: AbortSignal.timeout(3000),
    })
    if (result.error) throw new Error(result.error.message)
    return result.data.features
  }

  return {
    async read(): Promise<AgentFeatures> {
      if (Date.now() < expires) return features
      if (pending) return pending
      pending = (async () => {
        let ttl = AGENT_CONFIGURATION_TTL_MS
        try {
          features = share
            ? await cachedRead<AgentFeatures>({
                homeDir: share.homeDir,
                name: share.key,
                ttlMs: AGENT_CONFIGURATION_TTL_MS,
                read: retrieve,
              })
            : await retrieve()
        } catch {
          features = DEFAULT_FEATURES
          ttl = RETRY_MS
          if (!warned) {
            console.error(
              '[876 Projects MCP] Agent configuration unavailable; using feature defaults.'
            )
            warned = true
          }
        }
        // A shared entry may already be old: look again within a minute.
        expires = Date.now() + (share ? Math.min(ttl, RETRY_MS) : ttl)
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
