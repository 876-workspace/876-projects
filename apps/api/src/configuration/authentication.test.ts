import { describe, expect, it } from 'vitest'
import {
  oidcConfiguration,
  parseAuthProvider,
  validateAuthentication,
} from './authentication.js'
import { validateProviderConfiguration } from './providers.js'

const oidc = {
  AUTH_PROVIDER: 'oidc',
  OIDC_ISSUER_URL: 'https://idp.example.com/',
  OIDC_CLIENT_ID: 'id',
  OIDC_CLIENT_SECRET: 'secret',
  PROJECTS_PUBLIC_URL: 'https://projects.example.com/',
}

describe('authentication configuration', () => {
  it('defaults to local and rejects unknown values', () => {
    expect(parseAuthProvider({})).toBe('local')
    expect(() => parseAuthProvider({ AUTH_PROVIDER: 'saml' })).toThrow(
      'AUTH_PROVIDER must be local or oidc.'
    )
  })

  it('requires every OIDC variable', () => {
    expect(validateAuthentication({ AUTH_PROVIDER: 'oidc' })).toEqual(
      expect.arrayContaining([
        'OIDC_ISSUER_URL is required for oidc.',
        'OIDC_CLIENT_ID is required for oidc.',
        'OIDC_CLIENT_SECRET is required for oidc.',
        'PROJECTS_PUBLIC_URL is required for oidc.',
      ])
    )
    expect(validateAuthentication(oidc)).toEqual([])
  })

  it('requires https except for loopback development issuers', () => {
    expect(
      validateAuthentication({ ...oidc, OIDC_ISSUER_URL: 'http://idp.test' })
    ).toEqual(['OIDC_ISSUER_URL must be an https URL without credentials.'])
    expect(
      validateAuthentication({
        ...oidc,
        OIDC_ISSUER_URL: 'http://localhost:8080/realms/a',
      })
    ).toEqual([])
  })

  it('cannot be combined with hosted identity', () => {
    expect(
      validateAuthentication({ ...oidc, IDENTITY_PROVIDER: '876' })
    ).toContain('AUTH_PROVIDER=oidc requires IDENTITY_PROVIDER=local.')
  })

  it('uses the same identity profile for startup validation and OIDC requests', () => {
    expect(
      oidcConfiguration({ ...oidc, PROJECTS_PROVIDERS: ' ' }).redirectUri
    ).toBe('https://projects.example.com/callback')
    expect(() =>
      oidcConfiguration({ ...oidc, PROJECTS_PROVIDERS: '876' })
    ).toThrow('AUTH_PROVIDER=oidc requires IDENTITY_PROVIDER=local.')
    expect(
      oidcConfiguration({
        ...oidc,
        PROJECTS_PROVIDERS: '876',
        IDENTITY_PROVIDER: 'local',
      }).redirectUri
    ).toBe('https://projects.example.com/callback')
  })

  it('derives the redirect URI and trims the issuer', () => {
    const config = oidcConfiguration({
      ...oidc,
      OIDC_ALLOWED_EMAIL_DOMAINS: 'A.com, b.com',
    })
    expect(config.issuerUrl).toBe('https://idp.example.com')
    expect(config.redirectUri).toBe('https://projects.example.com/callback')
    expect(config.scopes).toBe('openid email profile')
    expect(config.allowedEmailDomains).toEqual(['a.com', 'b.com'])
  })

  it('is validated with the provider configuration at startup', () => {
    expect(() =>
      validateProviderConfiguration({
        LOCAL_AUTH_SECRET: 'x'.repeat(40),
        LOCAL_STORAGE_DIR: '/data',
        LOCAL_STORAGE_URL: 'http://localhost:4030/local/storage',
        AUTH_PROVIDER: 'oidc',
      })
    ).toThrow(/OIDC_ISSUER_URL is required for oidc/)
  })
})
