import { resolveClientBaseUrl } from './shared/core/client/index.js'

import type { ServiceCredential } from './shared/core/service-auth/client.js'

import type { ClientOptions } from './types.js'

const BaseUrlEnvKeys = [
  'NEXT_PUBLIC_PROJECTS_API_URL',
  'PROJECTS_API_URL',
  'NEXT_PUBLIC_PROJECTS_URL',
  'PROJECTS_URL',
] as const

function resolveBaseUrl(baseUrl?: string): string {
  const configured = resolveClientBaseUrl(baseUrl, BaseUrlEnvKeys)
  if (configured) return configured.replace(/\/$/, '')

  return 'http://localhost:4030'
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
  return {
    baseUrl: resolveBaseUrl(options.baseUrl),
    credential: options.credential,
    accessToken: options.accessToken,
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    requestId: options.requestId,
    agentSessionId: options.agentSessionId,
  }
}

export type Runtime = ReturnType<typeof buildRuntime>
