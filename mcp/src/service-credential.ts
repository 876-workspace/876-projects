import { createProjectsServiceCredential } from '@876/projects/service'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import type { Config } from './config.js'

const credentials = new WeakMap<Config, ServiceCredential>()
let testCredential: ServiceCredential | undefined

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
    })
    credentials.set(config, credential)
  }
  return credential
}

/** Test-only credential injection. */
export function resetServiceCredentialForTest(replacement?: ServiceCredential) {
  testCredential = replacement
}
