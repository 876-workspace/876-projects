import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createServiceAuthenticator } from './authenticate.js'
import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
  type ServicePrincipal,
} from '@876/projects/shared/core/service-auth/claims'
import { generateSecretKey } from './key-format.js'

function setup(overrides: Partial<ServicePrincipal> = {}) {
  let time = 1000
  const principal: ServicePrincipal = {
    appId: 'app_invoice',
    apiKeyId: 'key_invoice',
    appSlug: 'invoice',
    scopes: new Set(['billing.invoices.read']),
    boundary: 'platform',
    environment: 'development',
    organizationId: null,
    ...overrides,
  }
  const jwt = `${Buffer.from('{"alg":"RS256"}').toString('base64url')}.${Buffer.from('{"exp":1300}').toString('base64url')}.signature`
  const verify = vi
    .fn<(token: string) => Promise<ServicePrincipal | null>>()
    .mockResolvedValue(principal)
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () =>
    Response.json({
      object: 'service-token',
      accessToken: jwt,
      tokenType: 'Bearer',
      expiresIn: 300,
      expiresAt: 1300,
      audience: 'billing',
      scopes: [...principal.scopes],
      organizationId: principal.organizationId,
    })
  )
  const key = generateSecretKey('development').secret
  const options = {
    service: 'billing' as const,
    apiUrl: 'https://core.example',
    fetch,
    now: () => time,
    verifier: { verify },
  }
  const auth = createServiceAuthenticator(options)
  const headers = (values: Record<string, string>) => (name: string) =>
    values[name]
  return {
    principal,
    jwt,
    verify,
    fetch,
    key,
    options,
    auth,
    headers,
    raw: headers({ [API_KEY_HEADER]: key }),
    advance: (value: number) => {
      time = value
    },
  }
}

describe('createServiceAuthenticator', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  it('verifies the service-token header', async () => {
    const s = setup()
    expect(
      await s.auth.authenticate(s.headers({ [SERVICE_TOKEN_HEADER]: s.jwt }))
    ).toEqual(s.principal)
    expect(s.verify.mock.calls).toEqual([[s.jwt]])
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('does not fall back after an invalid service token', async () => {
    const s = setup()
    s.verify.mockResolvedValue(null)
    expect(
      await s.auth.authenticate(
        s.headers({
          [SERVICE_TOKEN_HEADER]: 'invalid',
          [API_KEY_HEADER]: s.key,
        })
      )
    ).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('treats an empty token header as present', async () => {
    const s = setup()
    s.verify.mockResolvedValue(null)
    expect(
      await s.auth.authenticate(
        s.headers({ [SERVICE_TOKEN_HEADER]: '', [API_KEY_HEADER]: s.key })
      )
    ).toBeNull()
    expect(s.verify.mock.calls).toEqual([['']])
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('exchanges a valid raw key for this service and verifies the token', async () => {
    const s = setup()
    expect(await s.auth.authenticate(s.raw)).toEqual(s.principal)
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/service-tokens',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            [API_KEY_HEADER]: s.key,
          },
          body: '{"audience":"billing"}',
          signal: expect.any(AbortSignal),
        },
      ],
    ])
    expect(s.verify.mock.calls).toEqual([[s.jwt]])
  })
  it('caches a verified principal until token expiry', async () => {
    const s = setup()
    await s.auth.authenticate(s.raw)
    s.advance(1299)
    expect(await s.auth.authenticate(s.raw)).toEqual(s.principal)
    expect(s.fetch).toHaveBeenCalledTimes(1)
    expect(s.verify).toHaveBeenCalledTimes(1)
  })
  it('expires the principal cache at exp', async () => {
    const s = setup()
    await s.auth.authenticate(s.raw)
    s.advance(1300)
    expect(await s.auth.authenticate(s.raw)).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(2)
  })
  it('negative-caches rejected tokens for thirty seconds', async () => {
    const s = setup()
    s.verify.mockResolvedValue(null)
    await s.auth.authenticate(s.raw)
    s.advance(1029)
    expect(await s.auth.authenticate(s.raw)).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(1)
    expect(s.verify).toHaveBeenCalledTimes(1)
  })
  it('retries exactly when the negative cache expires', async () => {
    const s = setup()
    s.verify.mockResolvedValueOnce(null)
    await s.auth.authenticate(s.raw)
    s.advance(1030)
    expect(await s.auth.authenticate(s.raw)).toEqual(s.principal)
    expect(s.fetch).toHaveBeenCalledTimes(2)
  })
  it('bounds the key cache so invented keys cannot grow it without limit', async () => {
    const s = setup()
    s.verify.mockResolvedValue(null)
    await s.auth.authenticate(s.raw)
    for (let i = 0; i < 1000; i++) {
      const invented = generateSecretKey('development').secret
      await s.auth.authenticate(s.headers({ [API_KEY_HEADER]: invented }))
    }
    s.fetch.mockClear()

    await s.auth.authenticate(s.raw)

    // The oldest entry was evicted, so the first key is exchanged again.
    expect(s.fetch).toHaveBeenCalledTimes(1)
  })
  it('negative-caches exchange failures', async () => {
    const s = setup()
    s.fetch.mockRejectedValue('offline')
    await s.auth.authenticate(s.raw)
    expect(await s.auth.authenticate(s.raw)).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(1)
    expect(s.verify).toHaveBeenCalledTimes(0)
  })
  it('rejects a bad checksum without network access', async () => {
    const s = setup()
    const key = s.key.slice(0, -1) + (s.key.endsWith('0') ? '1' : '0')
    expect(
      await s.auth.authenticate(s.headers({ [API_KEY_HEADER]: key }))
    ).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(0)
    expect(s.verify).toHaveBeenCalledTimes(0)
  })
  it('leaves legacy keys to the receiver legacy path', async () => {
    const s = setup()
    expect(
      await s.auth.authenticate(
        s.headers({ [API_KEY_HEADER]: '876_app_secret_legacy' })
      )
    ).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('rejects missing credentials without network access', async () => {
    const s = setup()
    expect(await s.auth.authenticate(s.headers({}))).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('shares concurrent raw-key exchanges', async () => {
    const s = setup()
    expect(
      await Promise.all([
        s.auth.authenticate(s.raw),
        s.auth.authenticate(s.raw),
      ])
    ).toEqual([s.principal, s.principal])
    expect(s.fetch).toHaveBeenCalledTimes(1)
    expect(s.verify).toHaveBeenCalledTimes(1)
  })
  it('isolates cache entries for different keys', async () => {
    const s = setup()
    await s.auth.authenticate(s.raw)
    expect(
      await s.auth.authenticate(
        s.headers({ [API_KEY_HEADER]: generateSecretKey('development').secret })
      )
    ).toEqual(s.principal)
    expect(s.fetch).toHaveBeenCalledTimes(2)
  })
  it('returns unauthenticated without a principal', async () => {
    const s = setup()
    expect(
      await s.auth.authorize(s.headers({}), {
        scope: 'billing.invoices.read',
        organizationId: null,
      })
    ).toEqual({ ok: false, reason: 'unauthenticated' })
  })
  it('returns forbidden without the required scope', async () => {
    const s = setup()
    expect(
      await s.auth.authorize(s.raw, {
        scope: 'billing.invoices.write',
        organizationId: null,
      })
    ).toEqual({ ok: false, reason: 'forbidden' })
  })
  it('allows platform grants without an organization', async () => {
    const s = setup()
    expect(
      await s.auth.authorize(s.raw, {
        scope: 'billing.invoices.read',
        organizationId: null,
      })
    ).toEqual({ ok: true, principal: s.principal })
  })
  it('allows platform grants for any organization', async () => {
    const s = setup()
    expect(
      await s.auth.authorize(s.raw, {
        scope: 'billing.invoices.read',
        organizationId: 'org_north',
      })
    ).toEqual({ ok: true, principal: s.principal })
  })
  it('allows organization grants for their organization', async () => {
    const s = setup({ boundary: 'organization', organizationId: 'org_north' })
    expect(
      await s.auth.authorize(s.raw, {
        scope: 'billing.invoices.read',
        organizationId: 'org_north',
      })
    ).toEqual({ ok: true, principal: s.principal })
  })
  it('forbids organization grants for other organizations', async () => {
    const s = setup({ boundary: 'organization', organizationId: 'org_north' })
    expect(
      await s.auth.authorize(s.raw, {
        scope: 'billing.invoices.read',
        organizationId: 'org_south',
      })
    ).toEqual({ ok: false, reason: 'forbidden' })
  })
  it('forbids organization grants on unbound requests', async () => {
    const s = setup({ boundary: 'organization', organizationId: 'org_north' })
    expect(
      await s.auth.authorize(s.raw, {
        scope: 'billing.invoices.read',
        organizationId: null,
      })
    ).toEqual({ ok: false, reason: 'forbidden' })
  })
  it('allows entitled grants bound to the requested organization', async () => {
    const s = setup({
      boundary: 'entitled-organizations',
      organizationId: 'org_north',
    })
    expect(
      await s.auth.authorize(s.raw, {
        scope: 'billing.invoices.read',
        organizationId: 'org_north',
      })
    ).toEqual({ ok: true, principal: s.principal })
  })
  it('forbids unbound entitled grants', async () => {
    const s = setup({ boundary: 'entitled-organizations' })
    expect(
      await s.auth.authorize(s.raw, {
        scope: 'billing.invoices.read',
        organizationId: 'org_north',
      })
    ).toEqual({ ok: false, reason: 'forbidden' })
  })
  it('contains injected verifier exceptions', async () => {
    const s = setup()
    s.verify.mockRejectedValue(new Error('verification failed'))
    expect(
      await s.auth.authenticate(s.headers({ [SERVICE_TOKEN_HEADER]: s.jwt }))
    ).toBeNull()
  })
  it.each([
    '<script>alert(1)</script>',
    "' OR '1'='1",
    '../../etc/passwd',
    '__proto__',
    '\u0000',
    '\u202e',
    'a'.repeat(10000),
  ])('rejects hostile key input %# without fetching', async (value) => {
    const s = setup()
    expect(
      await s.auth.authenticate(s.headers({ [API_KEY_HEADER]: value }))
    ).toBeNull()
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
})
