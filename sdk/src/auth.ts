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
        fetch: options.fetch,
      })
    },
  }
}

export type ProjectsAuthClient = ReturnType<typeof createProjectsAuthResource>
export type { SocialProvider, User } from './shared/account/types/auth.js'
export { createAuthError } from './shared/account/errors.js'
export type { SdkAuthErrorCode } from './shared/account/errors.js'
