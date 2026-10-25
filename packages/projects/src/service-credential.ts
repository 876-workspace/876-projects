import { createServiceCredential } from '@876/core/service-auth/client'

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
