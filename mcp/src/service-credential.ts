import { createFileServiceTokenStore } from '@876/agent-runtime'
import { createProjectsServiceCredential } from '@876/projects/service'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import type { Config } from './config.js'

const credentials = new WeakMap<Config, ServiceCredential>()
let testCredential: ServiceCredential | undefined
let sharedHome: string | undefined

/**
 * Shares issued tokens and agent configuration with the hooks, the daemon and
 * other MCP servers of this machine. The stdio entry point turns it on; a
 * hosted or embedded server keeps everything in its own memory.
 */
export function enableSharedLocalState(homeDir: string | undefined) {
  sharedHome = homeDir
}

export const sharedLocalHome = () => sharedHome

/** The token store for this key, when shared local state is on. */
export function sharedTokenStore(config: Config) {
  return sharedHome && config.secretKey
    ? createFileServiceTokenStore({
        homeDir: sharedHome,
        baseUrl: config.apiUrl,
        secretKey: config.secretKey,
      })
    : undefined
}

/** Reuse token exchanges for the same validated Projects configuration. */
export function serviceCredential(config: Config): ServiceCredential {
  const { delegationToken, connectCredential } = config
  if (delegationToken)
    return {
      headersFor: async () => ({
        data: { authorization: `Bearer ${delegationToken}` },
        error: null,
      }),
    }
  if (connectCredential) return connectCredential
  if (testCredential) return testCredential

  let credential = credentials.get(config)
  if (!credential) {
    credential = createProjectsServiceCredential({
      secretKey: config.secretKey,
      baseUrl: config.apiUrl,
      tokenStore: sharedTokenStore(config),
    })
    credentials.set(config, credential)
  }
  return credential
}

/** Test-only credential injection. */
export function resetServiceCredentialForTest(replacement?: ServiceCredential) {
  testCredential = replacement
}
