import { projectsFetch } from './request-timeout.js'
import { requireProjectsBaseUrl } from './base-url.js'
import {
  isProjectsOutageStatus,
  projectsApiUnavailable,
} from './api-availability.js'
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
  const baseUrl = requireProjectsBaseUrl(options.baseUrl)
  const fetchImpl = options.fetch ?? globalThis.fetch
  return createServiceCredential({
    secretKey: options.secretKey,
    apiUrl: baseUrl,
    validateSecretKey: (key) => key.trim().length > 0,
    fetch: (input, init) =>
      projectsFetch(fetchImpl)(input, { ...init, redirect: 'manual' }),
    tokenStore: options.tokenStore,
    unavailableError: (status) =>
      status === undefined || isProjectsOutageStatus(status)
        ? projectsApiUnavailable(baseUrl, status)
        : undefined,
  })
}
