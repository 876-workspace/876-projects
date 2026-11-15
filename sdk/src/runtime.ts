import { requireProjectsBaseUrl } from './base-url.js'
import type { ClientIdentity } from './client-compat.js'
import { SDK_VERSION } from './sdk-version.js'

import type { ServiceCredential } from './shared/core/service-auth/client.js'

import type { ClientOptions } from './types.js'

export const DEFAULT_SDK_CLIENT: ClientIdentity = {
  name: 'projects-sdk',
  version: SDK_VERSION,
}

/**
 * Service and operator clients authenticate with a first-party `credential`;
 * the native session client authenticates with the signed-in user's
 * `accessToken` and holds no service credential. The two are exclusive.
 */
export type RuntimeOptions = Omit<ClientOptions, 'credential'> & {
  credential?: ServiceCredential
  accessToken?: string
}

export function buildRuntime(options: RuntimeOptions) {
  if (options.credential && options.accessToken)
    throw new TypeError(
      'A Projects client accepts either a session token or a service credential.'
    )

  return {
    baseUrl: requireProjectsBaseUrl(options.baseUrl),
    credential: options.credential,
    accessToken: options.accessToken,
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    requestId: options.requestId,
    agentSessionId: options.agentSessionId,
    client: options.client ?? DEFAULT_SDK_CLIENT,
  }
}

export type Runtime = ReturnType<typeof buildRuntime>
