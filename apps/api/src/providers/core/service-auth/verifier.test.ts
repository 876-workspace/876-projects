import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose'
import { createServiceTokenVerifier } from './verifier.js'
import { principalFromClaims, serviceTokenClaimsSchema } from '@876/projects/shared/core/service-auth/claims'

let keys: Awaited<ReturnType<typeof generateKeyPair>>
let jwk: Awaited<ReturnType<typeof exportJWK>>
function claims(overrides: JWTPayload = {}): JWTPayload {
  return {
    iss: 'urn:876:core',
    sub: 'app_billing',
    aud: '876:billing',
    iat: 1000,
    exp: 1300,
    jti: 'token_invoice',
    token_use: 'service',
    scp: ['billing.invoices.read'],
    key_id: 'key_invoice',
    env: 'development',
    bnd: 'platform',
    org_id: null,
    app_slug: 'invoice',
    ...overrides,
  }
}
async function token(
  payload: JWTPayload = claims(),
  header = { alg: 'RS256', typ: '876-service+jwt', kid: 'core-signing' }
) {
  return new SignJWT(payload).setProtectedHeader(header).sign(keys.privateKey)
}
function setup() {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation(async () => Response.json({ keys: [jwk] }))
  const options = {
    service: 'billing' as const,
    apiUrl: 'https://core.example',
    fetch,
    now: () => 1000,
    environment: 'development' as const,
  }
  return { fetch, options, verifier: createServiceTokenVerifier(options) }
}

describe('createServiceTokenVerifier', () => {
  beforeAll(async () => {
    keys = await generateKeyPair('RS256')
    jwk = {
      ...(await exportJWK(keys.publicKey)),
      kid: 'core-signing',
      alg: 'RS256',
    }
  })
  beforeEach(() => {
    vi.clearAllMocks()
  })
  it('verifies a real RS256 service token through injected JWKS fetch', async () => {
    const s = setup()
    expect(await s.verifier.verify(await token())).toEqual(
      principalFromClaims(serviceTokenClaimsSchema.parse(claims()))
    )
    expect(s.fetch).toHaveBeenCalledTimes(1)
    expect(s.fetch.mock.calls[0]?.[0]).toBe(
      'https://core.example/oauth/.well-known/jwks.json'
    )
    expect(s.fetch.mock.calls[0]?.[1]).toEqual({
      method: 'GET',
      headers: expect.any(Headers),
      redirect: 'manual',
      signal: expect.any(AbortSignal),
    })
  })
  it('rejects the wrong issuer', async () => {
    expect(
      await setup().verifier.verify(
        await token(claims({ iss: 'urn:876:users' }))
      )
    ).toBeNull()
  })
  it('rejects the wrong audience', async () => {
    expect(
      await setup().verifier.verify(await token(claims({ aud: '876:crm' })))
    ).toBeNull()
  })
  it('rejects the wrong typ', async () => {
    expect(
      await setup().verifier.verify(
        await token(claims(), { alg: 'RS256', typ: 'JWT', kid: 'core-signing' })
      )
    ).toBeNull()
  })
  it('rejects a missing typ', async () => {
    expect(
      await setup().verifier.verify(
        await token(claims(), { alg: 'RS256', typ: '', kid: 'core-signing' })
      )
    ).toBeNull()
  })
  it('rejects an otherwise valid PS256 token', async () => {
    const pair = await generateKeyPair('PS256')
    const jwt = await new SignJWT(claims())
      .setProtectedHeader({ alg: 'PS256', typ: '876-service+jwt' })
      .sign(pair.privateKey)
    const s = setup()
    expect(await s.verifier.verify(jwt)).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('rejects the wrong token_use', async () => {
    expect(
      await setup().verifier.verify(
        await token(claims({ token_use: 'access' }))
      )
    ).toBeNull()
  })
  it('rejects expiry at the current second', async () => {
    expect(
      await setup().verifier.verify(await token(claims({ exp: 1000 })))
    ).toBeNull()
  })
  it('rejects expired tokens', async () => {
    expect(
      await setup().verifier.verify(await token(claims({ exp: 999 })))
    ).toBeNull()
  })
  it('rejects a production token in development', async () => {
    expect(
      await setup().verifier.verify(await token(claims({ env: 'production' })))
    ).toBeNull()
  })
  it('accepts the explicitly configured production environment', async () => {
    const s = setup()
    expect(
      await createServiceTokenVerifier({
        ...s.options,
        environment: 'production',
      }).verify(await token(claims({ env: 'production' })))
    ).toEqual(
      principalFromClaims(
        serviceTokenClaimsSchema.parse(claims({ env: 'production' }))
      )
    )
  })
  it('rejects malformed scope claims', async () => {
    expect(
      await setup().verifier.verify(
        await token(claims({ scp: 'billing.invoices.read' }))
      )
    ).toBeNull()
  })
  it('rejects a missing required claim', async () => {
    const payload: JWTPayload = claims()
    delete payload.key_id
    expect(await setup().verifier.verify(await token(payload))).toBeNull()
  })
  it('rejects a user access token signed by the same key', async () => {
    expect(
      await setup().verifier.verify(
        await token(
          {
            iss: 'https://876.example',
            sub: 'user_north',
            aud: '876:billing',
            token_use: 'access',
            exp: 1300,
          },
          { alg: 'RS256', typ: 'JWT', kid: 'core-signing' }
        )
      )
    ).toBeNull()
  })
  it('rejects malformed compact tokens', async () => {
    const s = setup()
    expect(await s.verifier.verify('malformed')).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('rejects signatures from a different key', async () => {
    const pair = await generateKeyPair('RS256')
    const jwt = await new SignJWT(claims())
      .setProtectedHeader({
        alg: 'RS256',
        typ: '876-service+jwt',
        kid: 'core-signing',
      })
      .sign(pair.privateKey)
    expect(await setup().verifier.verify(jwt)).toBeNull()
  })
  it('returns null for a JWKS outage', async () => {
    const s = setup()
    s.fetch.mockRejectedValue(new Error('offline'))
    expect(await s.verifier.verify(await token())).toBeNull()
  })
  it('returns null for a malformed JWKS response', async () => {
    const s = setup()
    s.fetch.mockImplementation(async () => Response.json({ keys: 'invalid' }))
    expect(await s.verifier.verify(await token())).toBeNull()
  })
  it('honors an explicit JWKS URL', async () => {
    const s = setup()
    expect(
      await createServiceTokenVerifier({
        ...s.options,
        jwksUrl: 'https://keys.example/jwks',
      }).verify(await token())
    ).toEqual(principalFromClaims(serviceTokenClaimsSchema.parse(claims())))
    expect(s.fetch.mock.calls[0]?.[0]).toBe('https://keys.example/jwks')
  })
  it('shares the JWKS cache across verifier instances for the same URL and fetch', async () => {
    const s = setup()
    const jwt = await token()
    await s.verifier.verify(jwt)
    expect(await createServiceTokenVerifier(s.options).verify(jwt)).toEqual(
      principalFromClaims(serviceTokenClaimsSchema.parse(claims()))
    )
    expect(s.fetch).toHaveBeenCalledTimes(1)
  })
  it('fails closed on an invalid JWKS URL', async () => {
    const s = setup()
    expect(
      await createServiceTokenVerifier({
        ...s.options,
        jwksUrl: 'invalid',
      }).verify(await token())
    ).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it.each([
    '<script>alert(1)</script>',
    "' OR '1'='1",
    '../../etc/passwd',
    '__proto__',
    '\u0000',
    '\u202e',
    'a'.repeat(10000),
  ])('rejects hostile token input %#', async (value) => {
    const s = setup()
    expect(await s.verifier.verify(value)).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
})
