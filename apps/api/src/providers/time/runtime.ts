import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import { resolveClientBaseUrl } from '@876/projects/shared/core/client/index'

export type TimeRuntime = {
  baseUrl: string
  /** First-party service credential for the service/operator tiers. */
  credential?: ServiceCredential
  /** App key string for the session tier, sent as `x-876-api-key`. */
  apiKey?: string
  accessToken?: string
  actorUserId?: string
  requiresAccessToken?: boolean
  fetch: typeof globalThis.fetch
  requestId?: string
}

type CommonOptions = {
  baseUrl?: string
  fetch?: typeof fetch
  requestId?: string
}
export type TimeSessionClientOptions = CommonOptions & {
  apiKey?: string
  accessToken?: string
}
export type TimeServiceClientOptions = CommonOptions & {
  credential: ServiceCredential
  actorUserId?: string
}
export type TimeOperatorClientOptions = CommonOptions & {
  credential: ServiceCredential
  actorUserId?: string
}

function baseUrl(explicit?: string) {
  return (resolveClientBaseUrl(explicit, ['TIME_API_URL']) ?? '').replace(
    /\/$/,
    ''
  )
}

export function createSessionRuntime(
  options: TimeSessionClientOptions = {}
): TimeRuntime {
  return {
    baseUrl: baseUrl(options.baseUrl),
    apiKey: options.apiKey,
    accessToken: options.accessToken,
    requiresAccessToken: true,
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    requestId: options.requestId,
  }
}
export function createServiceRuntime(
  options: TimeServiceClientOptions
): TimeRuntime {
  return {
    baseUrl: baseUrl(options.baseUrl),
    credential: options.credential,
    actorUserId: options.actorUserId,
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    requestId: options.requestId,
  }
}
export function createOperatorRuntime(
  options: TimeOperatorClientOptions
): TimeRuntime {
  return {
    baseUrl: baseUrl(options.baseUrl),
    credential: options.credential,
    actorUserId: options.actorUserId,
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    requestId: options.requestId,
  }
}
