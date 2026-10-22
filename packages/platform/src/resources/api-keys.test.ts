import { beforeEach, describe, expect, it, vi } from 'vitest'
import { create876PlatformOperatorClient } from '../operator'
import type { ApiKey, ApiKeyCreateParams } from '../types'

import { testCredential } from '../test-credential'

function key(overrides: Partial<ApiKey> = {}): ApiKey {
  return {
    object: 'api-key',
    id: 'key_invoice',
    appId: 'app_invoice',
    name: 'Invoice reader',
    description: null,
    environment: 'development',
    prefix: '876_sk_test_AbCd',
    last4: '1234',
    scopes: ['billing.invoices.read'],
    boundary: 'platform',
    organizationId: null,
    allowedIps: [],
    status: 'active',
    expiresAt: null,
    lastUsedAt: null,
    lastUsedIp: null,
    rolledFromId: null,
    createdBy: 'user_operator',
    createdAt: 1700000000,
    updatedAt: null,
    disabledAt: null,
    revokedAt: null,
    revokedReason: null,
    ...overrides,
  }
}
function setup(payload: unknown = key()) {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation(async () => Response.json(payload))
  const platform = create876PlatformOperatorClient({
    baseUrl: 'https://core.example',
    credential: testCredential().credential,
    requestId: 'req_invoice',
    fetch,
  })
  return { fetch, platform }
}
function request(method: string, body?: unknown, operatorUserId?: string) {
  return {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-876-api-key': 'tok_test_core_key',
      'x-request-id': 'req_invoice',
      ...(operatorUserId ? { 'x-876-operator-user-id': operatorUserId } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }
}
function createParams(): ApiKeyCreateParams {
  return {
    appId: 'app_invoice',
    name: 'Invoice reader',
    description: 'Reads invoices',
    environment: 'development',
    scopes: ['billing.invoices.read'],
    boundary: 'organization',
    organizationId: 'org_north',
    allowedIps: ['192.0.2.0/24'],
    expiresAt: 1800000000,
  }
}

describe('platform apiKeys', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  it('lists keys with no query', async () => {
    const payload = {
      object: 'list',
      data: [key()],
      hasMore: false,
      url: '/api-keys',
      totalCount: 1,
    }
    const s = setup(payload)
    expect(await s.platform.apiKeys.list()).toEqual({
      data: payload,
      error: null,
    })
    expect(s.fetch.mock.calls).toEqual([
      ['https://core.example/api-keys', request('GET')],
    ])
  })
  it('serializes every filter and cursor in camelCase', async () => {
    const s = setup()
    await s.platform.apiKeys.list({
      appId: 'app_invoice',
      status: 'active',
      environment: 'development',
      q: 'invoice reader',
      limit: 10,
      startingAfter: 'key_before',
      endingBefore: 'key_after',
    })
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/api-keys?appId=app_invoice&status=active&environment=development&q=invoice+reader&limit=10&startingAfter=key_before&endingBefore=key_after',
        request('GET'),
      ],
    ])
  })
  it('retrieves a key by id', async () => {
    const s = setup()
    expect(await s.platform.apiKeys.retrieve('key_invoice')).toEqual({
      data: key(),
      error: null,
    })
    expect(s.fetch.mock.calls).toEqual([
      ['https://core.example/api-keys/key_invoice', request('GET')],
    ])
  })
  it('creates a key and returns its one-time secret', async () => {
    const payload = { ...key(), secret: 'one-time-secret' }
    const s = setup(payload)
    const params = createParams()
    expect(
      await s.platform.apiKeys.create(params, {
        operatorUserId: 'user_operator',
      })
    ).toEqual({ data: payload, error: null })
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/api-keys',
        request('POST', params, 'user_operator'),
      ],
    ])
  })
  it('updates only the supplied mutable fields', async () => {
    const s = setup()
    const params = {
      name: 'Updated reader',
      description: null,
      scopes: [],
      allowedIps: [],
      expiresAt: null,
    }
    expect(
      await s.platform.apiKeys.update('key_invoice', params, {
        operatorUserId: 'user_operator',
      })
    ).toEqual({ data: key(), error: null })
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/api-keys/key_invoice',
        request('PATCH', params, 'user_operator'),
      ],
    ])
  })
  it('rolls a key with an overlap and operator attribution', async () => {
    const payload = {
      ...key({ id: 'key_rolled', rolledFromId: 'key_invoice' }),
      secret: 'new-secret',
    }
    const s = setup(payload)
    expect(
      await s.platform.apiKeys.roll(
        'key_invoice',
        { expiresIn: 3600 },
        { operatorUserId: 'user_operator' }
      )
    ).toEqual({ data: payload, error: null })
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/api-keys/key_invoice/roll',
        request('POST', { expiresIn: 3600 }, 'user_operator'),
      ],
    ])
  })
  it('rolls a key with immediate expiry', async () => {
    const s = setup()
    await s.platform.apiKeys.roll('key_invoice', {
      expiresIn: 0,
    })
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/api-keys/key_invoice/roll',
        request('POST', { expiresIn: 0 }),
      ],
    ])
  })
  it('disables a key with no body', async () => {
    const s = setup(key({ status: 'disabled' }))
    expect(
      await s.platform.apiKeys.disable('key_invoice', {
        operatorUserId: 'user_operator',
      })
    ).toEqual({ data: key({ status: 'disabled' }), error: null })
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/api-keys/key_invoice/disable',
        request('POST', undefined, 'user_operator'),
      ],
    ])
  })
  it('enables a key with no body', async () => {
    const s = setup()
    expect(
      await s.platform.apiKeys.enable('key_invoice', {
        operatorUserId: 'user_operator',
      })
    ).toEqual({ data: key(), error: null })
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/api-keys/key_invoice/enable',
        request('POST', undefined, 'user_operator'),
      ],
    ])
  })
  it('revokes a key with a reason', async () => {
    const s = setup()
    expect(
      await s.platform.apiKeys.revoke(
        'key_invoice',
        { reason: 'Replaced' },
        { operatorUserId: 'user_operator' }
      )
    ).toEqual({ data: key(), error: null })
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/api-keys/key_invoice/revoke',
        request('POST', { reason: 'Replaced' }, 'user_operator'),
      ],
    ])
  })
  it('revokes a key without parameters or attribution', async () => {
    const s = setup()
    await s.platform.apiKeys.revoke('key_invoice')
    expect(s.fetch.mock.calls).toEqual([
      ['https://core.example/api-keys/key_invoice/revoke', request('POST')],
    ])
  })
  it('retrieves usage with an explicit day count', async () => {
    const payload = {
      object: 'list',
      data: [
        {
          object: 'api-key-usage',
          day: '2026-09-27',
          audience: 'billing',
          issued: 10,
          requests: 12,
          denied: 2,
        },
      ],
    }
    const s = setup(payload)
    expect(await s.platform.apiKeys.usage('key_invoice', { days: 30 })).toEqual(
      { data: payload, error: null }
    )
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/api-keys/key_invoice/usage?days=30',
        request('GET'),
      ],
    ])
  })
  it('omits the usage query when days are omitted', async () => {
    const s = setup()
    await s.platform.apiKeys.usage('key_invoice')
    expect(s.fetch.mock.calls).toEqual([
      ['https://core.example/api-keys/key_invoice/usage', request('GET')],
    ])
  })
  it('unwraps an enveloped camelCase list with nullable totalCount', async () => {
    const payload = {
      object: 'list',
      data: [key()],
      hasMore: true,
      url: '/api-keys',
      totalCount: null,
    }
    const s = setup({ data: payload, error: null })
    expect(await s.platform.apiKeys.list()).toEqual({
      data: payload,
      error: null,
    })
  })
  it('does not retain operator attribution on subsequent calls', async () => {
    const s = setup()
    await s.platform.apiKeys.disable('key_invoice', {
      operatorUserId: 'user_operator',
    })
    await s.platform.apiKeys.enable('key_invoice')
    expect(s.fetch.mock.calls).toEqual([
      [
        'https://core.example/api-keys/key_invoice/disable',
        request('POST', undefined, 'user_operator'),
      ],
      ['https://core.example/api-keys/key_invoice/enable', request('POST')],
    ])
  })
  it('encodes an id as a single path segment', async () => {
    const s = setup()
    await s.platform.apiKeys.retrieve('key/a?b#c')
    expect(s.fetch.mock.calls).toEqual([
      ['https://core.example/api-keys/key%2Fa%3Fb%23c', request('GET')],
    ])
  })
  it('preserves registered error envelopes without HTTP metadata', async () => {
    const s = setup()
    s.fetch.mockImplementation(async () =>
      Response.json(
        {
          data: null,
          error: {
            code: 'api-key/invalid',
            message: 'Invalid key.',
            httpStatus: 401,
          },
        },
        { status: 401 }
      )
    )
    expect(await s.platform.apiKeys.retrieve('key_invoice')).toEqual({
      data: null,
      error: { code: 'api-key/invalid', message: 'Invalid key.' },
    })
  })
  it('removes hard deletion from the public resource', () => {
    expect(Object.keys(setup().platform.apiKeys).sort()).toEqual([
      'create',
      'disable',
      'enable',
      'list',
      'retrieve',
      'revoke',
      'roll',
      'update',
      'usage',
    ])
  })
})
