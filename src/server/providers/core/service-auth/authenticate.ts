import { decodeJwt } from 'jose'
import type { ApiService } from '@876/projects/shared/core/access/api-scopes'
import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
  canActForOrganization,
  hasServiceScope,
  type ServicePrincipal,
} from '@876/projects/shared/core/service-auth/claims'
import { createServiceCredential } from '@876/projects/shared/core/service-auth/client'
import { hashSecretKey, parseSecretKey } from './key-format.js'
import { createServiceTokenVerifier } from './verifier.js'

const KEY_CACHE_LIMIT = 1000

export type ServiceAuthDecision =
  | { ok: true; principal: ServicePrincipal }
  | { ok: false; reason: 'unauthenticated' | 'forbidden' }

export function createServiceAuthenticator(options: {
  service: ApiService
  apiUrl?: string
  fetch?: typeof fetch
  now?: () => number
  verifier?: ReturnType<typeof createServiceTokenVerifier>
}) {
  const verifier = options.verifier ?? createServiceTokenVerifier(options)
  const now = options.now ?? (() => Math.floor(Date.now() / 1000))
  const cache = new Map<
    string,
    { principal: ServicePrincipal | null; expiresAt: number }
  >()
  const pending = new Map<string, Promise<ServicePrincipal | null>>()

  // Anyone can compute a key with a valid checksum, so the cache must be
  // bounded or a flood of invented keys grows it without limit.
  function remember(
    hash: string,
    entry: { principal: ServicePrincipal | null; expiresAt: number }
  ): void {
    if (cache.size >= KEY_CACHE_LIMIT) {
      const at = now()
      for (const [cachedHash, cached] of cache)
        if (cached.expiresAt <= at) cache.delete(cachedHash)
    }
    while (cache.size >= KEY_CACHE_LIMIT) {
      const oldest = cache.keys().next().value
      if (oldest === undefined) break
      cache.delete(oldest)
    }
    cache.set(hash, entry)
  }

  async function exchange(
    key: string,
    hash: string
  ): Promise<ServicePrincipal | null> {
    let principal: ServicePrincipal | null = null
    let expiresAt = now() + 30
    try {
      const credential = createServiceCredential({ ...options, secretKey: key })
      const result = await credential.headersFor(options.service)
      const token = result.data?.[SERVICE_TOKEN_HEADER]
      if (token) {
        const verified = await verifier.verify(token)
        if (verified) {
          // Decode only after verification; the principal intentionally omits JWT metadata.
          const { exp } = decodeJwt(token)
          if (typeof exp === 'number' && exp > now()) {
            principal = verified
            expiresAt = exp
          }
        }
      }
    } catch {
      // Authentication fails closed, including an injected verifier's failure.
    }
    remember(hash, { principal, expiresAt })
    return principal
  }

  async function authenticate(
    getHeader: (name: string) => string | undefined
  ): Promise<ServicePrincipal | null> {
    const token = getHeader(SERVICE_TOKEN_HEADER)
    if (token !== undefined) {
      try {
        return await verifier.verify(token)
      } catch {
        return null
      }
    }
    const key = getHeader(API_KEY_HEADER)
    if (!key || !parseSecretKey(key)) return null
    const hash = hashSecretKey(key)
    const cached = cache.get(hash)
    if (cached && now() < cached.expiresAt) return cached.principal
    cache.delete(hash)
    const inFlight = pending.get(hash)
    if (inFlight) return inFlight
    const refresh = exchange(key, hash).finally(() => pending.delete(hash))
    pending.set(hash, refresh)
    return refresh
  }

  return {
    authenticate,
    async authorize(
      getHeader: (name: string) => string | undefined,
      requirement: { scope: string; organizationId: string | null }
    ): Promise<ServiceAuthDecision> {
      const principal = await authenticate(getHeader)
      if (!principal) return { ok: false, reason: 'unauthenticated' }
      if (
        !hasServiceScope(principal, requirement.scope) ||
        !canActForOrganization(principal, requirement.organizationId)
      )
        return { ok: false, reason: 'forbidden' }
      return { ok: true, principal }
    },
  }
}
