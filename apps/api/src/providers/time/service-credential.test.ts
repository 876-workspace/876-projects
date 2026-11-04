import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import { create876TimeOperatorClient } from './operator.js'
import { create876TimeServiceClient } from './service.js'

const TOKEN_HEADERS = { 'x-876-service-token': 'tok_test_time' }

function testCredential(headers: Record<string, string> = TOKEN_HEADERS) {
  const headersFor = vi.fn(
    async (): Promise<{ data: Record<string, string>; error: null }> => ({
      data: headers,
      error: null,
    })
  )
  return {
    credential: { headersFor } as unknown as ServiceCredential,
    headersFor,
  }
}

function failingCredential() {
  const headersFor = vi.fn(async () => ({
    data: null,
    error: {
      code: 'service-auth/not-configured',
      message: 'Service authentication is not configured.',
    },
  }))
  return {
    credential: { headersFor } as unknown as ServiceCredential,
    headersFor,
  }
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('time service credential', () => {
  it('sends exactly the credential headers for the time audience', async () => {
    // ARRANGE
    const { credential, headersFor } = testCredential({
      'x-876-service-token': 'tok_exact',
    })
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json(null))
    const client = create876TimeServiceClient({
      baseUrl: 'https://time.test',
      credential,
      fetch,
    })

    // ACT
    const result = await client.timers.retrieve('org_1')

    // ASSERT
    expect(result.error).toBeNull()
    expect(headersFor).toHaveBeenCalledWith('time')
    const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers)
    expect(headers.get('x-876-service-token')).toBe('tok_exact')
  })

  it('never sends a legacy static header', async () => {
    // ARRANGE
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(json(null))
    const client = create876TimeOperatorClient({
      baseUrl: 'https://time.test',
      credential: testCredential().credential,
      actorUserId: 'usr_1',
      fetch,
    })

    // ACT
    await client.timers.retrieve('org_1')

    // ASSERT
    const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers)
    expect(headers.get('x-actor-user-id')).toBe('usr_1')
    expect(headers.has('x-internal-key')).toBe(false)
    expect(headers.has('x-time-service-key')).toBe(false)
    expect(headers.has('x-876-service-key')).toBe(false)
    expect(headers.has('x-876-api-key')).toBe(false)
  })

  it('maps a credential failure to time/not-configured without a request', async () => {
    // ARRANGE
    const fetch = vi.fn<typeof globalThis.fetch>()
    const client = create876TimeServiceClient({
      baseUrl: 'https://time.test',
      credential: failingCredential().credential,
      fetch,
    })

    // ACT
    const result = await client.timers.retrieve('org_1')

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('time/not-configured')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('requests headers for the time audience on every request', async () => {
    // ARRANGE
    const { credential, headersFor } = testCredential()
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(json(null))
    const client = create876TimeOperatorClient({
      baseUrl: 'https://time.test',
      credential,
      fetch,
    })

    // ACT — two requests
    await client.timers.retrieve('org_1')
    await client.timers.retrieve('org_1')

    // ASSERT
    expect(headersFor).toHaveBeenCalledTimes(2)
    expect(headersFor).toHaveBeenCalledWith('time')
  })

  it('keeps the session tier on its app-key string without a credential', async () => {
    // ARRANGE
    const { create876TimeSessionClient } = await import('./session.js')
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(json(null))
    const client = create876TimeSessionClient({
      baseUrl: 'https://time.test',
      apiKey: 'app_key',
      accessToken: 'access',
      fetch,
    })

    // ACT
    const result = await client.timers.retrieve('org_1')

    // ASSERT
    expect(result.error).toBeNull()
    const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers)
    expect(headers.get('x-876-api-key')).toBe('app_key')
    expect(headers.has('x-internal-key')).toBe(false)
  })
})
