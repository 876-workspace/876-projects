import { projectsFetch } from './request-timeout.js'
import { createAuthResource } from './shared/account/resources/auth.js'
import {
  buildSafeBridgePath,
  fetchApiBridge,
  type ApiBridgeRequestInit,
} from './shared/core/fetch/bridge.js'

/** Authentication always uses the Projects origin, including cookie bridges. */
export function createProjectsAuthResource(options: {
  baseUrl: string
  fetch?: typeof fetch
}) {
  const auth = createAuthResource({
    baseUrl: options.baseUrl,
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    apiKey: undefined,
    accessToken: undefined,
    credentials: 'include',
    collectDeviceSignal: true,
  })
  return {
    ...auth,
    request(
      path: string[],
      init: Omit<ApiBridgeRequestInit, 'baseUrl' | 'fetch'> = {}
    ) {
      const safePath = buildSafeBridgePath('/auth', path)
      if (!safePath) throw new Error('Invalid authentication path')
      return fetchApiBridge(safePath, {
        ...init,
        baseUrl: options.baseUrl,
        fetch: projectsFetch(options.fetch ?? globalThis.fetch),
      })
    },
  }
}

export type ProjectsAuthClient = ReturnType<typeof createProjectsAuthResource>
export type {
  AuthChallenge,
  ContinueChallengeParams,
  SocialProvider,
  User,
} from './shared/account/types/auth.js'
export {
  AUTH_PENDING_HEADER,
  auth876ChallengeSchema,
  auth876ChallengeResponseSchema,
} from './shared/account/types/auth.js'
export { createAuthError } from './shared/account/errors.js'
export type { SdkAuthErrorCode } from './shared/account/errors.js'

/** A sign-in method the Projects API currently enables. */
export type AuthMethod = { kind: 'password' } | { kind: 'oidc'; label: string }

/**
 * Lists the sign-in methods enabled by `GET /v1/auth/methods`. An empty list
 * means the distribution renders its own sign-in flow.
 */
export async function fetchAuthMethods(options: {
  baseUrl: string
  fetch?: typeof fetch
  signal?: AbortSignal
}): Promise<AuthMethod[]> {
  const response = await projectsFetch(options.fetch ?? globalThis.fetch)(
    new URL('/v1/auth/methods', options.baseUrl),
    { headers: { accept: 'application/json' }, signal: options.signal }
  )
  if (!response.ok) throw new Error('Sign-in methods are unavailable.')
  const payload = (await response.json().catch(() => null)) as {
    data?: { methods?: unknown }
  } | null
  const methods = payload?.data?.methods
  if (!Array.isArray(methods))
    throw new Error('Sign-in methods returned an invalid response.')
  return methods.flatMap((method): AuthMethod[] => {
    if (method?.kind === 'password') return [{ kind: 'password' }]
    if (method?.kind === 'oidc' && typeof method.label === 'string')
      return [{ kind: 'oidc', label: method.label }]
    return [] // Additive method kinds from a newer API are ignored.
  })
}
