import { createHash, timingSafeEqual } from 'node:crypto'
import { API_KEY_HEADER, SERVICE_TOKEN_HEADER, type ServicePrincipal } from '@876/core/service-auth/claims'
import type { ScopedServiceAuthenticator } from '@876/core/service-auth/scoped'

/** An explicit self-hosted operator key; never accepts hosted service tokens. */
export const localServiceAuthenticator: ScopedServiceAuthenticator = {
  async authenticate(header) {
    const configured = process.env.LOCAL_SERVICE_KEY
    const supplied = header(API_KEY_HEADER)
    if (header(SERVICE_TOKEN_HEADER) !== undefined || !configured || Buffer.byteLength(configured) < 32 || !supplied) return null
    if (!timingSafeEqual(createHash('sha256').update(configured).digest(), createHash('sha256').update(supplied).digest())) return null
    return { appId: 'projects-local', apiKeyId: 'local-operator', appSlug: '876-projects',
      scopes: new Set(['projects.platform.manage']), boundary: 'platform', environment: 'development', organizationId: null } satisfies ServicePrincipal
  },
  async authorize(header, requirement) {
    const principal = await localServiceAuthenticator.authenticate(header)
    if (!principal) return { ok: false, reason: 'unauthenticated' }
    if (!principal.scopes.has(requirement.scope)) return { ok: false, reason: 'forbidden' }
    return { ok: true, principal }
  },
}
