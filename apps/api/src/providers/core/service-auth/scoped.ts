import type { ApiService } from '@876/projects/shared/core/access/api-scopes'
import {
  createServiceAuthenticator,
  type ServiceAuthDecision,
} from './authenticate.js'

export type ScopedServiceAuthenticator = ReturnType<
  typeof createServiceAuthenticator
>

const authenticators = new Map<ApiService, ScopedServiceAuthenticator>()

export function getScopedAuthenticator(
  service: ApiService
): ScopedServiceAuthenticator {
  const existing = authenticators.get(service)
  if (existing) return existing
  const created = createServiceAuthenticator({ service })
  authenticators.set(service, created)
  return created
}

export function setScopedAuthenticatorForTests(
  service: ApiService,
  value: ScopedServiceAuthenticator | null
): void {
  if (value) authenticators.set(service, value)
  else authenticators.delete(service)
}

export type HeaderReader = (name: string) => string | undefined

export function authorizeScoped(
  getHeader: HeaderReader,
  service: ApiService,
  scope: string,
  organizationId: string | null
): Promise<ServiceAuthDecision> {
  return getScopedAuthenticator(service).authorize(getHeader, {
    scope,
    organizationId,
  })
}
