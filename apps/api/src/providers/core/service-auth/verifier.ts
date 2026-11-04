import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose'
import type { ApiService } from '@876/projects/shared/core/access/api-scopes'
import { resolveClientBaseUrl } from '@876/projects/shared/core/client/runtime'
import {
  SERVICE_TOKEN_ISSUER,
  SERVICE_TOKEN_JWKS_PATH,
  SERVICE_TOKEN_TYPE,
  principalFromClaims,
  serviceTokenAudience,
  serviceTokenClaimsSchema,
  type ServicePrincipal,
} from '@876/projects/shared/core/service-auth/claims'
import {
  currentApiKeyEnvironment,
  type ApiKeyEnvironment,
} from '@876/projects/shared/core/service-auth/key-format'

const remoteKeySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>()
// Injected transports must not inherit another caller's fetch or trust material.
const customKeySets = new WeakMap<
  typeof fetch,
  Map<string, ReturnType<typeof createRemoteJWKSet>>
>()

export function createServiceTokenVerifier(options: {
  service: ApiService
  apiUrl?: string
  jwksUrl?: string
  environment?: ApiKeyEnvironment
  fetch?: typeof fetch
  now?: () => number
}): { verify(token: string): Promise<ServicePrincipal | null> } {
  const apiUrl = resolveClientBaseUrl(options.apiUrl, [
    'API_URL',
    'NEXT_PUBLIC_API_URL',
  ])
  const url =
    options.jwksUrl ??
    (apiUrl
      ? `${apiUrl.replace(/\/$/, '')}${SERVICE_TOKEN_JWKS_PATH}`
      : undefined)
  const environment =
    options.environment ?? currentApiKeyEnvironment(process.env)
  return {
    async verify(token) {
      try {
        if (!url) return null
        let cache = remoteKeySets
        if (options.fetch) {
          cache = customKeySets.get(options.fetch) ?? new Map()
          customKeySets.set(options.fetch, cache)
        }
        let jwks = cache.get(url)
        if (!jwks) {
          // jose 6.2.9 jwks/remote.d.ts supports this symbol-keyed fetch option.
          jwks = createRemoteJWKSet(new URL(url), {
            [customFetch]: options.fetch,
          })
          cache.set(url, jwks)
        }
        const { payload } = await jwtVerify(token, jwks, {
          algorithms: ['RS256'],
          issuer: SERVICE_TOKEN_ISSUER,
          audience: serviceTokenAudience(options.service),
          typ: SERVICE_TOKEN_TYPE,
          ...(options.now
            ? { currentDate: new Date(options.now() * 1000) }
            : {}),
        })
        const claims = serviceTokenClaimsSchema.safeParse(payload)
        if (!claims.success || claims.data.env !== environment) return null
        return principalFromClaims(claims.data)
      } catch {
        return null
      }
    },
  }
}
