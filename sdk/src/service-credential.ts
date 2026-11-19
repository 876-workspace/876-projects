import { requireProjectsBaseUrl } from './base-url.js'
import {
  createServiceCredential,
  type ServiceTokenStore,
} from './shared/core/service-auth/client.js'

/** Exchange credentials only with Projects; the API owns the identity provider. */
export function createProjectsServiceCredential(options: {
  secretKey: string | undefined
  baseUrl: string
  fetch?: typeof fetch
  tokenStore?: ServiceTokenStore
}) {
  return createServiceCredential({
    secretKey: options.secretKey,
    apiUrl: requireProjectsBaseUrl(options.baseUrl),
    validateSecretKey: (key) => key.trim().length > 0,
    fetch: options.fetch,
    tokenStore: options.tokenStore,
  })
}
