import { describe, expect, it, vi } from 'vitest'

import { create876WorkIntegrationClient } from './integration.js'
import { create876WorkOperatorClient } from './operator.js'
import { failingCredential, testCredential } from './test-credential.js'

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

const taskList = {
  object: 'list',
  data: [],
  has_more: false,
  total_count: 0,
  url: '/v1/organizations/org_1/tasks',
}

describe('work service credential', () => {
  it('sends exactly the credential headers for the work audience', async () => {
    // ARRANGE
    const { credential, headersFor } = testCredential({
      'x-876-service-token': 'tok_exact',
    })
    const fetch = vi.fn().mockResolvedValueOnce(json(taskList))
    const client = create876WorkOperatorClient({
      baseUrl: 'https://work.example.test',
      credential,
      fetch,
    })

    // ACT
    const result = await client.tasks.list('org_1')

    // ASSERT
    expect(result.error).toBeNull()
    expect(headersFor).toHaveBeenCalledWith('work')
    expect(fetch).toHaveBeenCalledWith(
      'https://work.example.test/v1/organizations/org_1/tasks',
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-876-service-token': 'tok_exact',
        }),
      })
    )
  })

  it('never sends a legacy static header from operator or integration', async () => {
    // ARRANGE
    const fetch = vi.fn().mockResolvedValue(json(taskList))
    const options = {
      baseUrl: 'https://work.example.test',
      credential: testCredential().credential,
      fetch,
    } as const

    // ACT
    await create876WorkOperatorClient(options).tasks.list('org_1')
    await create876WorkIntegrationClient(options).tasks.list('org_1')

    // ASSERT
    expect(fetch).toHaveBeenCalledTimes(2)
    for (const [, init] of fetch.mock.calls) {
      const headers = (init as { headers: Record<string, string> }).headers
      expect(headers).not.toHaveProperty('x-internal-key')
      expect(headers).not.toHaveProperty('x-876-api-key')
      expect(headers).not.toHaveProperty('x-876-service-key')
    }
  })

  it('maps a credential failure to work/not-configured without a request', async () => {
    // ARRANGE
    const fetch = vi.fn()
    const client = create876WorkIntegrationClient({
      baseUrl: 'https://work.example.test',
      credential: failingCredential().credential,
      fetch,
    })

    // ACT
    const result = await client.tasks.list('org_1')

    // ASSERT
    expect(result).toEqual({
      data: null,
      error: { code: 'work/not-configured', message: expect.any(String) },
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('requests headers for the work audience on every request', async () => {
    // ARRANGE
    const { credential, headersFor } = testCredential()
    const fetch = vi.fn().mockResolvedValue(json(taskList))
    const client = create876WorkOperatorClient({
      baseUrl: 'https://work.example.test',
      credential,
      fetch,
    })

    // ACT — two requests
    await client.tasks.list('org_1')
    await client.tasks.list('org_1')

    // ASSERT
    expect(headersFor).toHaveBeenCalledTimes(2)
    expect(headersFor).toHaveBeenCalledWith('work')
  })

  it('keeps the session tier on its app-key string without a credential', async () => {
    // ARRANGE
    const { create876WorkSessionClient } = await import('./session.js')
    const fetch = vi.fn().mockResolvedValueOnce(json(taskList))
    const client = create876WorkSessionClient({
      baseUrl: 'https://work.example.test',
      apiKey: '876_sk_test',
      accessToken: 'access',
      fetch,
    })

    // ACT
    const result = await client.tasks.list('org_1')

    // ASSERT
    expect(result.error).toBeNull()
    expect(fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-876-api-key': '876_sk_test',
        }),
      })
    )
  })
})
