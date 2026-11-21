import type { ApiService } from '../access/api-scopes.js'
import { sendClientRequest } from '../client/request.js'
import { getError, isErrorCode, toAppError } from '../lib/errors/helpers.js'
import type { AppError } from '../types/errors.js'
import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
  SERVICE_TOKEN_PATH,
  serviceTokenSchema,
  type ServiceToken,
} from './claims.js'
import { isSecretKey } from './key-format.js'

export type ServiceCredential = {
  headersFor(
    audience: ApiService,
    options?: { organizationId?: string }
  ): Promise<
    | { data: Record<string, string>; error: null }
    | { data: null; error: AppError }
  >
  /** Drops a token the API rejected so the next call exchanges a fresh one. */
  discard?(accessToken: string): Promise<void>
}

/** Optional durable cache so short-lived processes reuse issued tokens. */
export type ServiceTokenStore = {
  read(key: string): Promise<ServiceToken | null>
  write(key: string, token: ServiceToken): Promise<void>
  remove(key: string): Promise<void>
}

type HeaderResult = Awaited<ReturnType<ServiceCredential['headersFor']>>

export function createServiceCredential(options: {
  secretKey: string | undefined
  apiUrl?: string
  fetch?: typeof fetch
  now?: () => number
  validateSecretKey?: (key: string) => boolean
  tokenStore?: ServiceTokenStore
  /** Let the owning service describe an unavailable token endpoint. */
  unavailableError?: (status?: number) => AppError | undefined
}): ServiceCredential {
  const apiUrl = options.apiUrl?.trim()
  const now = options.now ?? (() => Math.floor(Date.now() / 1000))
  const cache = new Map<string, ServiceToken>()
  const pending = new Map<string, Promise<HeaderResult>>()
  const failure = (code: string, cause?: string): HeaderResult => ({
    data: null,
    error: {
      ...toAppError(getError(code)),
      ...(cause === undefined ? {} : { details: { cause } }),
    },
  })
  const headers = (token: ServiceToken): HeaderResult => ({
    data: { [SERVICE_TOKEN_HEADER]: token.accessToken },
    error: null,
  })

  async function exchange(
    audience: ApiService,
    organizationId: string | undefined,
    key: string,
    secretKey: string,
    baseUrl: string
  ): Promise<HeaderResult> {
    const deadline = new AbortController()
    // This shared refresh precedes SDK request signals. Keep its deadline
    // referenced so a standalone native adapter cannot exit while awaiting it.
    const timer = setTimeout(() => deadline.abort(), 10_000)
    const result = await sendClientRequest(
      { baseUrl, fetch: options.fetch ?? globalThis.fetch },
      {
        method: 'POST',
        signal: deadline.signal,
        path: SERVICE_TOKEN_PATH,
        headers: { [API_KEY_HEADER]: secretKey },
        body: {
          audience,
          ...(organizationId === undefined ? {} : { organizationId }),
        },
      }
    ).finally(() => clearTimeout(timer))
    if (deadline.signal.aborted || !result.ok) {
      const unavailable = options.unavailableError?.(
        deadline.signal.aborted || result.networkError ? undefined : result.status
      )
      if (unavailable) return { data: null, error: unavailable }
    }
    if (deadline.signal.aborted)
      return failure('service-auth/unavailable', 'token exchange timed out')
    if (result.networkError)
      return failure('service-auth/unavailable', 'token exchange network error')
    if (result.status === 401 || result.status === 403) {
      const payload = result.payload
      const error =
        typeof payload === 'object' && payload !== null && 'error' in payload
          ? payload.error
          : payload
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? error.code
          : undefined
      // Only registered codes are safe to log: a remote payload can echo a secret.
      console.warn('Service credential rejected', {
        code:
          typeof code === 'string' && isErrorCode(code) ? code : 'unrecognized',
      })
      return failure(
        'service-auth/credential-rejected',
        `token exchange rejected with status ${result.status}`
      )
    }
    if (!result.ok)
      return failure(
        'service-auth/unavailable',
        `token exchange failed with status ${result.status}`
      )
    const payload = result.payload
    const data =
      typeof payload === 'object' &&
      payload !== null &&
      'data' in payload &&
      'error' in payload &&
      payload.error === null
        ? payload.data
        : payload
    const parsed = serviceTokenSchema.safeParse(data)
    if (
      !parsed.success ||
      parsed.data.audience !== audience ||
      !parsed.data.accessToken ||
      parsed.data.expiresAt <= now()
    )
      return failure(
        'service-auth/invalid-response',
        'token exchange returned an invalid token'
      )
    cache.set(key, parsed.data)
    await options.tokenStore?.write(key, parsed.data).catch(() => undefined)
    return headers(parsed.data)
  }

  return {
    async headersFor(audience, requestOptions) {
      const secretKey = options.secretKey
      if (
        !secretKey ||
        !(options.validateSecretKey ?? isSecretKey)(secretKey) ||
        !apiUrl
      )
        return failure('service-auth/not-configured')
      if (audience === 'core')
        return { data: { [API_KEY_HEADER]: secretKey }, error: null }
      const organizationId = requestOptions?.organizationId
      const key = JSON.stringify([audience, organizationId ?? null])
      const cached = cache.get(key)
      if (cached && now() < cached.expiresAt - 60) return headers(cached)
      cache.delete(key)
      const inFlight = pending.get(key)
      if (inFlight) return inFlight
      const refresh = (async () => {
        const stored = await options.tokenStore
          ?.read(key)
          .catch(() => null)
        if (stored && stored.audience === audience && now() < stored.expiresAt - 60) {
          cache.set(key, stored)
          return headers(stored)
        }
        return exchange(audience, organizationId, key, secretKey, apiUrl)
      })().finally(() => pending.delete(key))
      pending.set(key, refresh)
      return refresh
    },
    async discard(accessToken) {
      for (const [key, token] of cache) {
        if (token.accessToken !== accessToken) continue
        cache.delete(key)
        await options.tokenStore?.remove(key).catch(() => undefined)
      }
    },
  }
}
