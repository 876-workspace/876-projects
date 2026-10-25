import { createServiceCredential } from './shared/core/service-auth/client.js'

/** Exchange credentials only with Projects; the API owns the identity provider. */
export function createProjectsServiceCredential(options: {
  secretKey: string | undefined
  baseUrl: string
  fetch?: typeof fetch
}) {
  return createServiceCredential({
    secretKey: options.secretKey,
    apiUrl: options.baseUrl,
    fetch: options.fetch,
  })
}
