import { z } from 'zod'

import {
  API_KEY_BOUNDARIES,
  API_SERVICES,
  type ApiKeyBoundary,
  type ApiService,
} from '../access/api-scopes.js'
import { API_KEY_ENVIRONMENTS, type ApiKeyEnvironment } from './key-format.js'

/**
 * The service-token contract, shared by the issuer (Core) and every verifier.
 *
 * Core signs service tokens with the same RS256 key as user access tokens, so
 * three independent markers keep the two from ever being confused: the JWT
 * `typ` header, the `token_use` claim, and an issuer no user token carries.
 * A verifier must check all three plus the audience. Claim names follow the
 * existing Core JWT spelling (`token_use`, `org_id`) because the token is a
 * wire protocol, not an 876 JSON resource.
 */

export const SERVICE_TOKEN_ISSUER = 'urn:876:core'
export const SERVICE_TOKEN_TYPE = '876-service+jwt'
export const SERVICE_TOKEN_USE = 'service'
export const SERVICE_TOKEN_TTL_SECONDS = 300

/** Header carrying a service token on a service-to-service request. */
export const SERVICE_TOKEN_HEADER = 'x-876-service-token'
/** Header carrying a raw secret key. */
export const API_KEY_HEADER = 'x-876-api-key'

/** Core path that exchanges a secret key for a service token. */
export const SERVICE_TOKEN_PATH = '/service-tokens'
/** Core path serving the public signing keys. */
export const SERVICE_TOKEN_JWKS_PATH = '/oauth/.well-known/jwks.json'

export function serviceTokenAudience(service: ApiService): string {
  return `876:${service}`
}

const verifiedOperatorClaimSchema = z.object({
  id: z.string().min(1).max(128),
  display_name: z.string().min(1).max(200).optional(),
  /** Permissions the issuer verified for this operator. */
  permissions: z.array(z.string()).default([]),
})

export const serviceTokenClaimsSchema = z.object({
  iss: z.literal(SERVICE_TOKEN_ISSUER),
  /** The acting app id. */
  sub: z.string().min(1),
  aud: z.string().min(1),
  iat: z.number().int(),
  exp: z.number().int(),
  jti: z.string().min(1),
  token_use: z.literal(SERVICE_TOKEN_USE),
  /** Catalog scopes for the audience service only. */
  scp: z.array(z.string()),
  key_id: z.string().min(1),
  env: z.enum(API_KEY_ENVIRONMENTS),
  bnd: z.enum(API_KEY_BOUNDARIES),
  /** The one organization the token may act for; null for a platform token. */
  org_id: z.string().min(1).nullable(),
  /** Slug of the app the key belongs to, for audience-side attribution. */
  app_slug: z.string().min(1),
  /**
   * The verified human operator the calling service acts for. Only the token
   * issuer sets it; a verifier must never take it from a header or body.
   */
  operator: verifiedOperatorClaimSchema.optional(),
  /** Alias for `operator` accepted from service-token issuers. */
  actor: verifiedOperatorClaimSchema.optional(),
})

export type ServiceTokenClaims = z.infer<typeof serviceTokenClaimsSchema>

export const serviceTokenRequestSchema = z.strictObject({
  audience: z.enum(API_SERVICES),
  organizationId: z.string().min(1).max(128).optional(),
})

export type ServiceTokenRequest = z.infer<typeof serviceTokenRequestSchema>

export const serviceTokenSchema = z.object({
  object: z.literal('service-token'),
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().int(),
  expiresAt: z.number().int(),
  audience: z.enum(API_SERVICES),
  scopes: z.array(z.string()),
  organizationId: z.string().nullable(),
})

export type ServiceToken = z.infer<typeof serviceTokenSchema>

/** The verified caller on a service-to-service request. */
export type ServicePrincipal = {
  appId: string
  apiKeyId: string
  appSlug: string
  scopes: ReadonlySet<string>
  boundary: ApiKeyBoundary
  environment: ApiKeyEnvironment
  /** Set when the token is bound to one organization. */
  organizationId: string | null
  /** Verified operator from the signed claim; null when none was asserted. */
  operator?: {
    userId: string
    displayName: string | null
    permissions: ReadonlySet<string>
  } | null
}

export function principalFromClaims(
  claims: ServiceTokenClaims
): ServicePrincipal {
  const operatorClaim = claims.operator ?? claims.actor
  return {
    appId: claims.sub,
    apiKeyId: claims.key_id,
    appSlug: claims.app_slug,
    scopes: new Set(claims.scp),
    boundary: claims.bnd,
    environment: claims.env,
    organizationId: claims.org_id,
    operator: operatorClaim
      ? {
          userId: operatorClaim.id,
          displayName: operatorClaim.display_name ?? null,
          permissions: new Set(operatorClaim.permissions),
        }
      : null,
  }
}

export function hasServiceScope(
  principal: ServicePrincipal,
  scope: string
): boolean {
  return principal.scopes.has(scope)
}

/**
 * Whether the caller may act on `organizationId` (`null` = a request that
 * names no organization).
 *
 * An organization-bound token reaches only its own organization. An unbound
 * token is valid only for a platform-boundary key: an entitled-organizations
 * key always receives an organization-bound token, so an unbound token from
 * one would indicate a forged or mis-issued claim set and is refused.
 */
export function canActForOrganization(
  principal: ServicePrincipal,
  organizationId: string | null
): boolean {
  if (principal.organizationId !== null)
    return organizationId === principal.organizationId

  return principal.boundary === 'platform'
}
