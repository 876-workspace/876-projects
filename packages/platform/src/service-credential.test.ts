import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { create876PlatformOperatorClient } from './operator'
import { failingCredential, testCredential } from './test-credential'

const BASE = 'https://core.example'

function keysPayload() {
  return {
    object: 'list',
    data: [],
    hasMore: false,
    url: '/api-keys',
    totalCount: 0,
  }
}

function successFetch(payload: unknown = keysPayload()) {
  return vi.fn<typeof fetch>().mockResolvedValue(Response.json(payload))
}

describe('platform service credential', () => {
  it('sends exactly the credential headers for the core audience', async () => {
    const { credential, headersFor } = testCredential({
      'x-876-api-key': 'key_exact',
    })
    const fetchMock = successFetch()
    const platform = create876PlatformOperatorClient({
      baseUrl: BASE,
      credential,
      fetch: fetchMock,
    })

    const result = await platform.apiKeys.list()

    expect(result.error).toBeNull()
    expect(headersFor).toHaveBeenCalledWith('core')
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api-keys`,
      expect.objectContaining({
        headers: expect.objectContaining({ 'x-876-api-key': 'key_exact' }),
      })
    )
  })

  it('never sends a legacy static header', async () => {
    const fetchMock = successFetch()
    const platform = create876PlatformOperatorClient({
      baseUrl: BASE,
      credential: testCredential().credential,
      fetch: fetchMock,
    })

    await platform.apiKeys.list()

    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>
    expect(headers).not.toHaveProperty('x-internal-key')
    expect(headers).not.toHaveProperty('x-876-service-key')
    expect(headers).not.toHaveProperty('x-876-service-app')
  })

  it('passes a credential failure through without fetching', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const platform = create876PlatformOperatorClient({
      baseUrl: BASE,
      credential: failingCredential().credential,
      fetch: fetchMock,
    })

    const result = await platform.apiKeys.list()

    expect(result).toEqual({
      data: null,
      error: {
        code: 'service-auth/not-configured',
        message: 'Service authentication is not configured.',
      },
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requests headers for the core audience on every request', async () => {
    const { credential, headersFor } = testCredential()
    const fetchMock = successFetch()
    const platform = create876PlatformOperatorClient({
      baseUrl: BASE,
      credential,
      fetch: fetchMock,
    })

    await platform.apiKeys.list()
    await platform.apiKeys.list()

    expect(headersFor).toHaveBeenCalledTimes(2)
    expect(headersFor).toHaveBeenCalledWith('core')
  })

  it('still forwards caller headers alongside the credential headers', async () => {
    const fetchMock = successFetch()
    const platform = create876PlatformOperatorClient({
      baseUrl: BASE,
      credential: testCredential().credential,
      requestId: 'req_1',
      fetch: fetchMock,
    })

    await platform.apiKeys.list()

    const headers = fetchMock.mock.calls[0]?.[1]?.headers
    expect(headers).toMatchObject({
      'x-876-api-key': 'tok_test_core_key',
      'x-request-id': 'req_1',
    })
  })
})
