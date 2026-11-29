import { generateId as generateCoreId } from '@876/projects/shared/core/lib/id/index'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { SignJWT, createRemoteJWKSet, jwtVerify } from 'jose'
import {
  oidcConfiguration,
  type OidcConfiguration,
} from '../../configuration/authentication.js'
import { PROJECTS_PRODUCT_MANIFEST } from '@876/projects/product'
import { generateId } from '../../platform/ids.js'
import { createLocalSession } from './local-auth.js'
import { localSigningKey } from './local-signing.js'
import { localIdentityRepository as repository } from './local.repository.js'

/**
 * Generic OpenID Connect sign-in (authorization code + PKCE) for self-hosted
 * Projects. The browser transaction (state, nonce, PKCE verifier) travels in a
 * short-lived signed token that the web app keeps in an httpOnly cookie, so the
 * API holds no per-attempt state. Sessions are the ordinary local sessions.
 */

const TRANSACTION_SECONDS = 600
const FETCH_TIMEOUT_MS = 10_000

export type OidcFailure =
  | 'invalid-transaction'
  | 'state-mismatch'
  | 'provider-error'
  | 'invalid-token'
  | 'email-unverified'
  | 'email-not-allowed'
  | 'no-organization'

export class OidcError extends Error {
  constructor(
    readonly reason: OidcFailure,
    message: string
  ) {
    super(message)
    this.name = 'OidcError'
  }
}

interface DiscoveryDocument {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
}

const discoveryCache = new Map<
  string,
  { at: number; document: DiscoveryDocument }
>()
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

export function resetOidcCachesForTest(): void {
  discoveryCache.clear()
  jwksCache.clear()
}

async function discover(config: OidcConfiguration): Promise<DiscoveryDocument> {
  const cached = discoveryCache.get(config.issuerUrl)
  if (cached && Date.now() - cached.at < 3_600_000) return cached.document
  const response = await fetch(
    config.issuerUrl + '/.well-known/openid-configuration',
    { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
  ).catch(() => null)
  if (!response?.ok)
    throw new OidcError('provider-error', 'OIDC discovery failed.')
  const document = (await response.json().catch(() => null)) as Partial<
    Record<keyof DiscoveryDocument, unknown>
  > | null
  if (
    !document ||
    document.issuer !== config.issuerUrl ||
    typeof document.authorization_endpoint !== 'string' ||
    typeof document.token_endpoint !== 'string' ||
    typeof document.jwks_uri !== 'string'
  )
    throw new OidcError('provider-error', 'OIDC discovery is invalid.')
  const value = document as unknown as DiscoveryDocument
  discoveryCache.set(config.issuerUrl, { at: Date.now(), document: value })
  return value
}

const base64Url = (bytes: Buffer) => bytes.toString('base64url')

export interface OidcBegin {
  authorizationUrl: string
  /** Opaque, signed; keep it in an httpOnly cookie and send it back on completion. */
  transaction: string
  maxAgeSeconds: number
}

export async function beginOidcSignIn(
  returnTo: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<OidcBegin> {
  const config = oidcConfiguration(env)
  const discovery = await discover(config)
  const state = base64Url(randomBytes(24))
  const nonce = base64Url(randomBytes(24))
  const verifier = base64Url(randomBytes(48))
  const challenge = base64Url(createHash('sha256').update(verifier).digest())
  const url = new URL(discovery.authorization_endpoint)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', config.redirectUri)
  url.searchParams.set('scope', config.scopes)
  url.searchParams.set('state', state)
  url.searchParams.set('nonce', nonce)
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  const transaction = await new SignJWT({ state, nonce, verifier, returnTo })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('projects-oidc')
    .setAudience('projects-oidc-transaction')
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + TRANSACTION_SECONDS)
    .sign(localSigningKey())
  return {
    authorizationUrl: url.toString(),
    transaction,
    maxAgeSeconds: TRANSACTION_SECONDS,
  }
}

const safeEqual = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export interface VerifiedExternalIdentity {
  issuer: string
  subject: string
  email: string
  emailVerified: boolean
  name: string
}

async function exchangeCode(
  config: OidcConfiguration,
  discovery: DiscoveryDocument,
  input: { code: string; verifier: string; nonce: string }
): Promise<VerifiedExternalIdentity> {
  const response = await fetch(discovery.token_endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
      authorization:
        'Basic ' +
        Buffer.from(
          encodeURIComponent(config.clientId) +
            ':' +
            encodeURIComponent(config.clientSecret)
        ).toString('base64'),
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: input.code,
      redirect_uri: config.redirectUri,
      code_verifier: input.verifier,
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).catch(() => null)
  if (!response?.ok)
    throw new OidcError('provider-error', 'The code exchange was rejected.')
  const tokens = (await response.json().catch(() => null)) as {
    id_token?: unknown
  } | null
  if (typeof tokens?.id_token !== 'string')
    throw new OidcError('invalid-token', 'No identity token was returned.')
  let jwks = jwksCache.get(discovery.jwks_uri)
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(discovery.jwks_uri), {
      timeoutDuration: FETCH_TIMEOUT_MS,
    })
    jwksCache.set(discovery.jwks_uri, jwks)
  }
  let claims
  try {
    claims = (
      await jwtVerify(tokens.id_token, jwks, {
        issuer: config.issuerUrl,
        audience: config.clientId,
        algorithms: [
          'RS256',
          'RS384',
          'RS512',
          'ES256',
          'ES384',
          'EdDSA',
          'PS256',
        ],
      })
    ).payload
  } catch {
    throw new OidcError('invalid-token', 'The identity token is invalid.')
  }
  if (typeof claims.nonce !== 'string' || !safeEqual(claims.nonce, input.nonce))
    throw new OidcError('invalid-token', 'The identity token nonce is invalid.')
  if (typeof claims.sub !== 'string' || !claims.sub)
    throw new OidcError('invalid-token', 'The identity token has no subject.')
  const email = typeof claims.email === 'string' ? claims.email : ''
  return {
    issuer: config.issuerUrl,
    subject: claims.sub,
    email: email.trim().toLowerCase(),
    emailVerified: claims.email_verified === true,
    name:
      (typeof claims.name === 'string' && claims.name.trim()) ||
      email.split('@')[0] ||
      'User',
  }
}

/** Members created by sign-in can read and work on issues; administration is granted separately. */
export function defaultMemberPermissions(): string[] {
  const extra = new Set([
    'issues.create',
    'issues.edit',
    'comments.create',
    'comments.edit',
  ])
  return PROJECTS_PRODUCT_MANIFEST.permissions
    .map((permission) => permission.key)
    .filter((key) => key.endsWith('.view') || extra.has(key))
}

async function resolveUser(
  config: OidcConfiguration,
  identity: VerifiedExternalIdentity
) {
  const linked = await repository.userByExternalIdentity(
    identity.issuer,
    identity.subject
  )
  if (linked) return linked
  // First sign-in: the email must be verified before it can claim an account.
  if (!identity.emailVerified || !identity.email)
    throw new OidcError(
      'email-unverified',
      'The identity provider did not verify an email address.'
    )
  if (
    config.allowedEmailDomains.length &&
    !config.allowedEmailDomains.includes(identity.email.split('@')[1] ?? '')
  )
    throw new OidcError(
      'email-not-allowed',
      'This email domain is not allowed.'
    )
  const user =
    (await repository.userByEmail(identity.email)) ??
    (await repository.createUser({
      id: generateCoreId('user'),
      email: identity.email,
      name: identity.name,
      // Not a valid scrypt hash, so password sign-in can never succeed for this account.
      passwordHash: '!oidc',
    }))
  await repository.linkExternalIdentity({
    id: generateId('localExternalIdentity'),
    issuer: identity.issuer,
    subject: identity.subject,
    userId: user.id,
  })
  return user
}

async function resolveOrganization(
  config: OidcConfiguration,
  userId: string
): Promise<string> {
  const memberships = (await repository.routingMemberships(userId)).filter(
    (row) => row.active && row.user.active && row.organization.active
  )
  const preferred = config.defaultOrganizationId
  const chosen =
    memberships.find((row) => row.organizationId === preferred) ??
    memberships[0]
  if (chosen) return chosen.organizationId
  // Membership is never created implicitly unless the operator names the organization.
  if (!preferred) throw new OidcError('no-organization', 'No organization.')
  const organization = await repository.organization(preferred)
  if (!organization?.active)
    throw new OidcError('no-organization', 'Unknown organization.')
  await repository.createMembership({
    id: generateCoreId('membership'),
    organizationId: preferred,
    userId,
    role: config.defaultRole,
    permissions: defaultMemberPermissions(),
  })
  return preferred
}

export async function completeOidcSignIn(
  input: { code: string; state: string; transaction: string },
  env: NodeJS.ProcessEnv = process.env
): Promise<{ token: string; expiresAt: number; returnTo: string }> {
  const config = oidcConfiguration(env)
  let transaction
  try {
    transaction = (
      await jwtVerify(input.transaction, localSigningKey(), {
        algorithms: ['HS256'],
        issuer: 'projects-oidc',
        audience: 'projects-oidc-transaction',
      })
    ).payload as {
      state?: string
      nonce?: string
      verifier?: string
      returnTo?: string
    }
  } catch {
    throw new OidcError('invalid-transaction', 'The sign-in attempt expired.')
  }
  if (!transaction.state || !transaction.nonce || !transaction.verifier)
    throw new OidcError(
      'invalid-transaction',
      'The sign-in attempt is invalid.'
    )
  if (!safeEqual(transaction.state, input.state))
    throw new OidcError('state-mismatch', 'The sign-in state does not match.')
  const discovery = await discover(config)
  const identity = await exchangeCode(config, discovery, {
    code: input.code,
    verifier: transaction.verifier,
    nonce: transaction.nonce,
  })
  const user = await resolveUser(config, identity)
  if (!user.active)
    throw new OidcError('no-organization', 'The account is inactive.')
  const organizationId = await resolveOrganization(config, user.id)
  const session = await createLocalSession(user.id, organizationId)
  if (!session)
    throw new OidcError('no-organization', 'The membership is inactive.')
  return { ...session, returnTo: transaction.returnTo ?? '/' }
}
