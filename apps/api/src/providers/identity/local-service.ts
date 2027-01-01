import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { localSigningKey } from './local-signing.js'
import { localFailure, localSuccess } from '../local-result.js'
import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
  type ServicePrincipal,
} from '@876/projects/shared/core/service-auth/claims'
import type { ProviderServiceAuthenticator as ServiceAuthenticator } from '@876/projects/providers'

const issuer = 'projects-local-service'
/** Names the installation's own key, never a person. */
export const LOCAL_OPERATOR_USER_ID = 'local-operator'
const principal = (organizationId: string | null): ServicePrincipal => ({
  appId: 'projects-local',
  apiKeyId: 'local-operator',
  appSlug: '876-projects',
  scopes: new Set([
    'projects.platform.manage',
    'guidance.read',
    'guidance.draft',
    'guidance.publish',
  ]),
  boundary: 'platform',
  environment: 'development',
  organizationId,
  // The local installation has one operator who holds every guidance permission.
  operator: {
    userId: LOCAL_OPERATOR_USER_ID,
    displayName: 'Local operator',
    permissions: new Set([
      'guidance.read',
      'guidance.draft',
      'guidance.publish',
    ]),
  },
})

export async function exchangeLocalServiceToken(
  secretKey: string,
  input: { audience: 'projects'; organizationId?: string }
) {
  const caller = await localServiceAuthenticator.authenticate((name) =>
    name === API_KEY_HEADER ? secretKey : undefined
  )
  if (!caller)
    return {
      status: 401,
      payload: localFailure(
        'service-auth/credential-rejected',
        'Service credential rejected.'
      ),
    }
  const expiresAt = Math.floor(Date.now() / 1000) + 300
  const token = await new SignJWT({
    token_use: 'service',
    org_id: input.organizationId ?? null,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'projects-local-service+jwt' })
    .setIssuer(issuer)
    .setAudience('876:projects')
    .setSubject('local-operator')
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(localSigningKey())
  return {
    status: 200,
    payload: localSuccess({
      object: 'service-token',
      accessToken: token,
      tokenType: 'Bearer',
      expiresIn: 300,
      expiresAt,
      audience: input.audience,
      scopes: [...caller.scopes],
      organizationId: input.organizationId ?? null,
    }),
  }
}

/** Local tokens have a distinct issuer and type and never accept hosted credentials. */
export const localServiceAuthenticator: ServiceAuthenticator = {
  async authenticate(header) {
    const configured = process.env.LOCAL_SERVICE_KEY
    const supplied = header(API_KEY_HEADER)
    if (!configured || Buffer.byteLength(configured) < 32) return null
    const token = header(SERVICE_TOKEN_HEADER)
    if (token !== undefined) {
      if (supplied !== undefined) return null
      try {
        const { payload, protectedHeader } = await jwtVerify(
          token,
          localSigningKey(),
          {
            algorithms: ['HS256'],
            issuer,
            audience: '876:projects',
          }
        )
        if (
          protectedHeader.typ !== 'projects-local-service+jwt' ||
          payload.token_use !== 'service' ||
          payload.sub !== 'local-operator' ||
          !payload.exp ||
          !payload.jti ||
          !(payload.org_id === null || typeof payload.org_id === 'string')
        )
          return null
        return principal(payload.org_id)
      } catch {
        return null
      }
    }
    if (!supplied) return null
    if (
      !timingSafeEqual(
        createHash('sha256').update(configured).digest(),
        createHash('sha256').update(supplied).digest()
      )
    )
      return null
    return principal(null)
  },
  async authorize(header, requirement) {
    const principal = await localServiceAuthenticator.authenticate(header)
    if (!principal) return { ok: false, reason: 'unauthenticated' }
    if (!principal.scopes.has(requirement.scope))
      return { ok: false, reason: 'forbidden' }
    if (
      principal.organizationId !== null &&
      principal.organizationId !== requirement.organizationId
    )
      return { ok: false, reason: 'forbidden' }
    return { ok: true, principal }
  },
}
