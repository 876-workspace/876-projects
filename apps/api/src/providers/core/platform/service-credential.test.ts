import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { create876PlatformClient } from './index.js'
import { failingCredential, testCredential } from './test-credential.js'

const BASE = 'https://api.876.test'

const LOCATION = {
  object: 'org_location',
  id: 'loc_kingston',
  organization_id: 'org_rocketship',
  name: 'Kingston branch',
  code: 'br_kingston',
}

function successFetch() {
  return vi.fn<typeof fetch>().mockResolvedValue(
    new Response(JSON.stringify({ data: LOCATION, error: null }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  )
}

describe('core platform service credential', () => {
  it('sends exactly the credential headers for the core audience', async () => {
    const { credential, headersFor } = testCredential({
      'x-876-api-key': 'key_exact',
    })
    const fetchMock = successFetch()
    const $876 = create876PlatformClient({
      baseUrl: BASE,
      credential,
      fetch: fetchMock,
    })

    const result = await $876.locations.retrieve('org_rocketship', 'loc_kingston')

    expect(result).toEqual({ data: LOCATION, error: null })
    expect(headersFor).toHaveBeenCalledWith('core')
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(init.headers).toMatchObject({ 'x-876-api-key': 'key_exact' })
  })

  it('never sends a legacy static header', async () => {
    const fetchMock = successFetch()
    const $876 = create876PlatformClient({
      baseUrl: BASE,
      credential: testCredential().credential,
      fetch: fetchMock,
    })

    await $876.locations.retrieve('org_rocketship', 'loc_kingston')

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    const headers = init.headers as Record<string, string>
    expect(headers).not.toHaveProperty('x-internal-key')
    expect(headers).not.toHaveProperty('x-876-service-key')
    expect(headers).not.toHaveProperty('x-876-service-app')
  })

  it('passes a credential failure through without fetching', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const $876 = create876PlatformClient({
      baseUrl: BASE,
      credential: failingCredential().credential,
      fetch: fetchMock,
    })

    const result = await $876.locations.retrieve('org_rocketship', 'loc_kingston')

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
    const $876 = create876PlatformClient({
      baseUrl: BASE,
      credential,
      fetch: fetchMock,
    })

    await $876.locations.retrieve('org_rocketship', 'loc_kingston')
    await $876.locations.retrieve('org_rocketship', 'loc_kingston')

    expect(headersFor).toHaveBeenCalledTimes(2)
    expect(headersFor).toHaveBeenCalledWith('core')
  })

  it('still forwards the request id alongside credential headers', async () => {
    const fetchMock = successFetch()
    const $876 = create876PlatformClient({
      baseUrl: BASE,
      credential: testCredential().credential,
      requestId: 'req_1',
      fetch: fetchMock,
    })

    await $876.locations.retrieve('org_rocketship', 'loc_kingston')

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(init.headers).toMatchObject({
      'x-876-api-key': 'tok_test_core_key',
      'x-request-id': 'req_1',
    })
  })
})
