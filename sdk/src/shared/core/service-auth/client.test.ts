import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServiceCredential } from './client.js'
import { getError, toAppError } from '../lib/errors/helpers.js'
import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
  type ServiceToken,
} from './claims.js'

function setup(overrides: Partial<ServiceToken> = {}) {
  let time = 1000
  const token: ServiceToken = {
    object: 'service-token',
    accessToken: 'signed-token',
    tokenType: 'Bearer',
    expiresIn: 300,
    expiresAt: 1300,
    audience: 'billing',
    scopes: ['billing.invoices.read'],
    organizationId: null,
    ...overrides,
  }
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation(async () => Response.json(token))
  const secretKey = '876_sk_test_private-credential'
  const options = {
    secretKey,
    apiUrl: 'https://core.example',
    fetch,
    now: () => time,
  }
  return {
    token,
    fetch,
    secretKey,
    options,
    client: createServiceCredential(options),
    advance: (value: number) => {
      time = value
    },
  }
}
const success = {
  data: { [SERVICE_TOKEN_HEADER]: 'signed-token' },
  error: null,
}
const failure = (code: string, cause?: string) => ({
  data: null,
  error: expect.objectContaining({
    ...toAppError(getError(code)),
    ...(cause === undefined ? {} : { details: { cause } }),
  }),
})

describe('createServiceCredential', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('API_URL', '')
    vi.stubEnv('NEXT_PUBLIC_API_URL', '')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })
  it('returns the raw header for Core without fetching', async () => {
    const s = setup()
    expect(await s.client.headersFor('core')).toEqual({
      data: { [API_KEY_HEADER]: s.secretKey },
      error: null,
    })
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('exchanges with the exact URL headers and body', async () => {
    const s = setup()
    expect(await s.client.headersFor('billing')).toEqual(success)
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/service-tokens',
        {
          method: 'POST',
          signal: expect.any(AbortSignal),
          headers: {
            'Content-Type': 'application/json',
            [API_KEY_HEADER]: s.secretKey,
          },
          body: '{"audience":"billing"}',
        },
      ],
    ])
  })
  it('sends organizationId in the exchange body', async () => {
    const s = setup({ organizationId: 'org_north' })
    expect(
      await s.client.headersFor('billing', { organizationId: 'org_north' })
    ).toEqual(success)
    expect(s.fetch).toHaveBeenCalledWith(
      'https://core.example/service-tokens',
      {
        method: 'POST',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          [API_KEY_HEADER]: s.secretKey,
        },
        body: '{"audience":"billing","organizationId":"org_north"}',
      }
    )
  })
  it('reuses cached tokens before the refresh window', async () => {
    const s = setup()
    await s.client.headersFor('billing')
    s.advance(1239)
    expect(await s.client.headersFor('billing')).toEqual(success)
    expect(s.fetch).toHaveBeenCalledTimes(1)
  })
  it('refreshes exactly sixty seconds before expiry', async () => {
    const s = setup()
    await s.client.headersFor('billing')
    s.advance(1240)
    expect(await s.client.headersFor('billing')).toEqual(success)
    expect(s.fetch).toHaveBeenCalledTimes(2)
  })
  it('refreshes an expired cache entry', async () => {
    const s = setup()
    await s.client.headersFor('billing')
    s.advance(1300)
    s.fetch.mockImplementation(async () =>
      Response.json({ ...s.token, expiresAt: 1600 })
    )
    expect(await s.client.headersFor('billing')).toEqual(success)
    expect(s.fetch).toHaveBeenCalledTimes(2)
  })
  it('shares concurrent refreshes', async () => {
    const s = setup()
    expect(
      await Promise.all(
        Array.from({ length: 10 }, () => s.client.headersFor('billing'))
      )
    ).toEqual(Array(10).fill(success))
    expect(s.fetch).toHaveBeenCalledTimes(1)
  })
  it('bounds a shared token refresh and allows the next attempt to recover', async () => {
    vi.useFakeTimers()
    const s = setup()
    s.fetch.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Timed out', 'AbortError')),
            { once: true }
          )
        })
    )
    const first = s.client.headersFor('billing')
    const second = s.client.headersFor('billing')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await Promise.all([first, second])).toEqual([
      failure('service-auth/unavailable'),
      failure('service-auth/unavailable'),
    ])
    expect(s.fetch).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    expect(await s.client.headersFor('billing')).toEqual(success)
    expect(s.fetch).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('separates organization caches', async () => {
    const s = setup()
    await s.client.headersFor('billing', { organizationId: 'org_north' })
    await s.client.headersFor('billing', { organizationId: 'org_south' })
    expect(
      await s.client.headersFor('billing', { organizationId: 'org_north' })
    ).toEqual(success)
    expect(s.fetch).toHaveBeenCalledTimes(2)
  })
  it('separates unbound and organization caches', async () => {
    const s = setup()
    await s.client.headersFor('billing')
    expect(
      await s.client.headersFor('billing', { organizationId: 'org_north' })
    ).toEqual(success)
    expect(s.fetch).toHaveBeenCalledTimes(2)
  })
  it('separates audience caches', async () => {
    const s = setup()
    await s.client.headersFor('billing')
    s.fetch.mockImplementation(async () =>
      Response.json({ ...s.token, audience: 'crm' })
    )
    expect(await s.client.headersFor('crm')).toEqual(success)
    expect(s.fetch).toHaveBeenCalledTimes(2)
  })
  it('rejects missing credentials without fetching', async () => {
    const s = setup()
    expect(
      await createServiceCredential({
        ...s.options,
        secretKey: undefined,
      }).headersFor('billing')
    ).toEqual(failure('service-auth/not-configured'))
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('rejects legacy credentials without fetching', async () => {
    const s = setup()
    expect(
      await createServiceCredential({
        ...s.options,
        secretKey: '876_app_secret_legacy',
      }).headersFor('billing')
    ).toEqual(failure('service-auth/not-configured'))
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('rejects empty credentials without fetching', async () => {
    const s = setup()
    expect(
      await createServiceCredential({ ...s.options, secretKey: '' }).headersFor(
        'billing'
      )
    ).toEqual(failure('service-auth/not-configured'))
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('rejects a missing API URL without fetching', async () => {
    const s = setup()
    expect(
      await createServiceCredential({
        ...s.options,
        apiUrl: undefined,
      }).headersFor('billing')
    ).toEqual(failure('service-auth/not-configured'))
    expect(s.fetch).toHaveBeenCalledTimes(0)
  })
  it('does not use API_URL implicitly', async () => {
    const s = setup()
    vi.stubEnv('API_URL', s.options.apiUrl)
    expect(
      await createServiceCredential({
        ...s.options,
        apiUrl: undefined,
      }).headersFor('billing')
    ).toEqual(failure('service-auth/not-configured'))
    expect(s.fetch).not.toHaveBeenCalled()
  })
  it('does not use NEXT_PUBLIC_API_URL implicitly', async () => {
    const s = setup()
    vi.stubEnv('NEXT_PUBLIC_API_URL', s.options.apiUrl)
    expect(
      await createServiceCredential({
        ...s.options,
        apiUrl: undefined,
      }).headersFor('billing')
    ).toEqual(failure('service-auth/not-configured'))
    expect(s.fetch).not.toHaveBeenCalled()
  })
  it('maps network exceptions without exposing their message', async () => {
    const s = setup()
    s.fetch.mockRejectedValue(new Error(s.secretKey))
    expect(await s.client.headersFor('billing')).toEqual(
      failure('service-auth/unavailable')
    )
  })
  it('maps 401 and logs only the registered Core code', async () => {
    const s = setup()
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
    s.fetch.mockImplementation(async () =>
      Response.json(
        { error: { code: 'api-key/invalid', message: s.secretKey } },
        { status: 401 }
      )
    )
    expect(await s.client.headersFor('billing')).toEqual(
      failure('service-auth/credential-rejected')
    )
    expect(log.mock.calls).toEqual([
      ['Service credential rejected', { code: 'api-key/invalid' }],
    ])
  })
  it('maps 403 and never logs an untrusted code containing a key', async () => {
    const s = setup()
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
    s.fetch.mockImplementation(async () =>
      Response.json({ code: s.secretKey }, { status: 403 })
    )
    expect(await s.client.headersFor('billing')).toEqual(
      failure('service-auth/credential-rejected')
    )
    expect(log.mock.calls).toEqual([
      ['Service credential rejected', { code: 'unrecognized' }],
    ])
  })
  it('maps Core outages to unavailable', async () => {
    const s = setup()
    s.fetch.mockImplementation(async () => new Response('', { status: 503 }))
    expect(await s.client.headersFor('billing')).toEqual(
      failure(
        'service-auth/unavailable',
        'token exchange failed with status 503'
      )
    )
  })
  it('names a sanitized cause and never leaks the secret key', async () => {
    const s = setup()
    s.fetch.mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: 'usage_exceeded' }), {
          status: 503,
        })
    )
    const result = await s.client.headersFor('billing')
    expect(result).toEqual(
      failure(
        'service-auth/unavailable',
        'token exchange failed with status 503'
      )
    )
    expect(JSON.stringify(result)).not.toContain(s.secretKey)
    expect(JSON.stringify(result)).not.toContain('usage_exceeded')
  })
  it('rejects malformed JSON', async () => {
    const s = setup()
    s.fetch.mockImplementation(async () => new Response('invalid'))
    expect(await s.client.headersFor('billing')).toEqual(
      failure('service-auth/invalid-response')
    )
  })
  it('rejects malformed token resources', async () => {
    const s = setup()
    s.fetch.mockImplementation(async () =>
      Response.json({ accessToken: s.secretKey })
    )
    expect(await s.client.headersFor('billing')).toEqual(
      failure('service-auth/invalid-response')
    )
  })
  it('rejects a token for another audience', async () => {
    const s = setup({ audience: 'crm' })
    expect(await s.client.headersFor('billing')).toEqual(
      failure('service-auth/invalid-response')
    )
  })
  it('rejects already expired tokens', async () => {
    const s = setup({ expiresAt: 1000 })
    expect(await s.client.headersFor('billing')).toEqual(
      failure('service-auth/invalid-response')
    )
  })
  it('accepts the standard success envelope', async () => {
    const s = setup()
    s.fetch.mockImplementation(async () =>
      Response.json({ data: s.token, error: null })
    )
    expect(await s.client.headersFor('billing')).toEqual(success)
  })
  it('never caches failures or retains failed in-flight requests', async () => {
    const s = setup()
    s.fetch.mockRejectedValueOnce('offline')
    expect(await s.client.headersFor('billing')).toEqual(
      failure('service-auth/unavailable')
    )
    expect(await s.client.headersFor('billing')).toEqual(success)
    expect(s.fetch).toHaveBeenCalledTimes(2)
  })
  it.each([401, 403, 500, 200])(
    'does not cache HTTP or malformed failures (%s)',
    async (status) => {
      const s = setup()
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      s.fetch.mockImplementation(async () => Response.json({}, { status }))
      await s.client.headersFor('billing')
      await s.client.headersFor('billing')
      expect(s.fetch).toHaveBeenCalledTimes(2)
    }
  )
})
