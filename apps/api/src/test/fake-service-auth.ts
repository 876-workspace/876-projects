import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
  type ServicePrincipal,
} from '@876/projects/shared/core/service-auth/claims'
import type { ProviderServiceAuthenticator as ServiceAuthenticator } from '@876/projects/providers'

export type FakeServiceAuthenticator = ServiceAuthenticator

export type FakePrincipalOptions = {
  appId?: string
  apiKeyId?: string
  appSlug?: string
  scopes?: string[]
  boundary?: ServicePrincipal['boundary']
  environment?: ServicePrincipal['environment']
  organizationId?: string | null
  operator?: ServicePrincipal['operator']
}

export function fakePrincipal(
  options: FakePrincipalOptions = {}
): ServicePrincipal {
  return {
    appId: options.appId ?? 'app_test_console',
    apiKeyId: options.apiKeyId ?? 'key_test_1',
    appSlug: options.appSlug ?? '876-console',
    scopes: new Set(options.scopes ?? []),
    boundary: options.boundary ?? 'platform',
    environment: options.environment ?? 'development',
    organizationId: options.organizationId ?? null,
    ...(options.operator ? { operator: options.operator } : {}),
  }
}

/**
 * Module-boundary stub for the Core service authenticator. It honors the same
 * credential headers as the real one and enforces scope plus organization
 * binding with the production semantics: unknown tokens are unauthenticated,
 * scope or organization mismatches are forbidden.
 */
export function createFakeServiceAuthenticator(
  tokens: Record<string, ServicePrincipal> = {}
): FakeServiceAuthenticator {
  async function authenticate(
    getHeader: (name: string) => string | undefined
  ): Promise<ServicePrincipal | null> {
    const presented =
      getHeader(SERVICE_TOKEN_HEADER) ?? getHeader(API_KEY_HEADER)
    if (!presented) return null
    return tokens[presented] ?? null
  }

  return {
    authenticate,
    authorize: async (getHeader, requirement) => {
      const principal = await authenticate(getHeader)
      if (!principal) return { ok: false, reason: 'unauthenticated' }
      if (!principal.scopes.has(requirement.scope))
        return { ok: false, reason: 'forbidden' }
      if (principal.organizationId !== null) {
        if (requirement.organizationId !== principal.organizationId)
          return { ok: false, reason: 'forbidden' }
      } else if (principal.boundary !== 'platform') {
        return { ok: false, reason: 'forbidden' }
      }
      return { ok: true, principal }
    },
  }
}
