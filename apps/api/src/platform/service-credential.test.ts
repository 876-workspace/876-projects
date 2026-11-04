import { resetServiceCredentialForTest } from '../providers/identity/876.js'
import { create876BillingIntegrationClient } from '../providers/billing/integration/index.js'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { workClient } from '../providers/work/876.js'
import { serviceCredential } from './service-credential.js'

function fakeCredential(headers: Record<string, string>) {
  const headersFor = vi.fn(
    async () => ({ data: headers, error: null }) as const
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

const fetchMock = vi.fn<typeof fetch>()

function sentHeaders(callIndex = 0) {
  return new Headers(fetchMock.mock.calls[callIndex]?.[1]?.headers)
}

describe('projects service credential', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetServiceCredentialForTest(undefined)
    process.env.WORK_API_URL = 'https://work.example.test'
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ data: null, error: null }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      })
    )
  })

  afterEach(() => {
    delete process.env.WORK_API_URL
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('keeps a selected hosted Work provider credential independent of local identity', async () => {
    vi.stubEnv('IDENTITY_PROVIDER', 'local')
    const { credential, headersFor } = fakeCredential({
      'x-876-service-token': 'tok_work',
    })
    resetServiceCredentialForTest(credential)
    await workClient().calendars.list('org_1', { limit: 1 })
    expect(headersFor).toHaveBeenCalledExactlyOnceWith('work')
    expect(sentHeaders().get('x-876-service-token')).toBe('tok_work')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sends exactly the credential headers on a Work request with no legacy key', async () => {
    const { credential, headersFor } = fakeCredential({
      'x-876-service-token': 'tok_work',
    })
    resetServiceCredentialForTest(credential)

    await workClient().calendars.list('org_1', { limit: 1 })

    expect(headersFor).toHaveBeenCalledWith('work')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const headers = sentHeaders()
    expect(headers.get('x-876-service-token')).toBe('tok_work')
    expect(headers.get('x-876-api-key')).toBeNull()
    expect(headers.get('x-internal-key')).toBeNull()
  })

  it('maps a Work credential failure to work/not-configured without a request', async () => {
    const { credential } = failingCredential()
    resetServiceCredentialForTest(credential)

    const result = await workClient().calendars.list('org_1', { limit: 1 })

    expect(result).toEqual({
      data: null,
      error: { code: 'work/not-configured', message: expect.any(String) },
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('bounds Work reads with a ten-second deadline', async () => {
    const { credential } = fakeCredential({ 'x-876-service-token': 'tok_work' })
    resetServiceCredentialForTest(credential)
    const deadline = new AbortController()
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(deadline.signal)
    try {
      await workClient().calendars.list('org_1', { limit: 1 })
      const signal = fetchMock.mock.calls[0]?.[1]?.signal
      expect(timeout).toHaveBeenCalledWith(10_000)
      expect(signal?.aborted).toBe(false)
      deadline.abort()
      expect(signal?.aborted).toBe(true)
    } finally {
      timeout.mockRestore()
    }
  })

  it('sends exactly the credential headers on a Billing request with no legacy key', async () => {
    const { credential, headersFor } = fakeCredential({
      'x-876-service-token': 'tok_billing',
    })
    resetServiceCredentialForTest(credential)

    // Same construction as the finance service's billing client.
    const billing = create876BillingIntegrationClient({
      baseUrl: 'https://billing.example.test',
      credential: serviceCredential(),
    })
    await billing.customers.list('org_1', { limit: 1 })

    expect(headersFor).toHaveBeenCalledWith('billing')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const headers = sentHeaders()
    expect(headers.get('x-876-service-token')).toBe('tok_billing')
    expect(headers.get('x-876-api-key')).toBeNull()
    expect(headers.get('x-internal-key')).toBeNull()
  })

  it('maps a Billing credential failure to billing/integration-not-configured without a request', async () => {
    const { credential } = failingCredential()
    resetServiceCredentialForTest(credential)

    const billing = create876BillingIntegrationClient({
      baseUrl: 'https://billing.example.test',
      credential: serviceCredential(),
    })
    const result = await billing.customers.list('org_1', { limit: 1 })

    expect(result).toEqual({
      data: null,
      error: {
        code: 'billing/integration-not-configured',
        message: 'Billing integration is not configured.',
      },
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
