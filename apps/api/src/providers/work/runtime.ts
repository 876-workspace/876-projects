import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

export type WorkRuntime = {
  baseUrl: string
  /** First-party service credential for the operator/integration tiers. */
  credential?: ServiceCredential
  /** App key string for the session tier, sent as `x-876-api-key`. */
  apiKey?: string
  accessToken?: string
  requiresAccessToken?: boolean
  fetch: typeof globalThis.fetch
  requestId?: string
}

export type WorkOperatorClientOptions = {
  baseUrl?: string
  credential: ServiceCredential
  fetch?: typeof globalThis.fetch
  requestId?: string
}

export type WorkIntegrationClientOptions = {
  baseUrl?: string
  credential: ServiceCredential
  fetch?: typeof globalThis.fetch
  requestId?: string
}

export type WorkSessionClientOptions = {
  baseUrl?: string
  apiKey?: string
  accessToken?: string
  fetch?: typeof globalThis.fetch
  requestId?: string
}

export function createWorkRuntime(
  options: WorkOperatorClientOptions
): WorkRuntime {
  return {
    baseUrl: (options.baseUrl ?? '').replace(/\/$/, ''),
    credential: options.credential,
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    requestId: options.requestId,
  }
}

export function createWorkIntegrationRuntime(
  options: WorkIntegrationClientOptions
): WorkRuntime {
  return {
    baseUrl: (options.baseUrl ?? '').replace(/\/$/, ''),
    credential: options.credential,
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    requestId: options.requestId,
  }
}

export function createWorkSessionRuntime(
  options: WorkSessionClientOptions
): WorkRuntime {
  return {
    baseUrl: (options.baseUrl ?? '').replace(/\/$/, ''),
    apiKey: options.apiKey,
    accessToken: options.accessToken,
    requiresAccessToken: true,
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    requestId: options.requestId,
  }
}
