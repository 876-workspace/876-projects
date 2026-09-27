import type { ServiceCredential } from '@876/core/service-auth/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createProjectsOperatorClient } from './server'
import {
  resetServiceCredentialForTest,
  serviceCredential,
} from './service-credential'
import { getTimeOperatorClient } from './time-client'

const SECRET = '876_sk_test_mcp_secret'
const CORE_URL = 'https://core.example.test'

function fakeCredential(headers: Record<string, string>) {
  const headersFor = vi.fn(async () => ({ data: headers, error: null }) as const)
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

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function sentHeaders(callIndex = 0) {
  return new Headers(fetchMock.mock.calls[callIndex]?.[1]?.headers)
}

const config = {
  apiUrl: 'https://projects.example.test',
  secretKey: SECRET,
  organizationId: 'org_test_123',
}

describe('projects-mcp service credential', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.API_URL = CORE_URL
    process.env.API_876_SECRET_KEY = SECRET
    process.env.TIME_API_URL = 'https://time.example.test'
    resetServiceCredentialForTest(undefined)
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValue(jsonResponse(400, { data: null, error: null }))
  })

  it('exchanges the secret for a projects token with no legacy header', async () => {
    const now = Math.floor(Date.now() / 1000)
    fetchMock.mockImplementation(async (input, init) => {
      expect(String(input)).toBe(`${CORE_URL}/service-tokens`)
      const headers = new Headers(init?.headers)
      expect(headers.get('x-876-api-key')).toBe(SECRET)
      expect(headers.get('x-internal-key')).toBeNull()
      expect(JSON.parse(String(init?.body))).toMatchObject({
        audience: 'projects',
      })
      return jsonResponse(200, {
        data: {
          object: 'service-token',
          accessToken: 'tok_projects',
          tokenType: 'Bearer',
          expiresIn: 300,
          expiresAt: now + 300,
          audience: 'projects',
          scopes: ['projects.platform.manage'],
          organizationId: null,
        },
        error: null,
      })
    })

    const result = await serviceCredential().headersFor('projects')

    expect(result).toEqual({
      data: { 'x-876-service-token': 'tok_projects' },
      error: null,
    })
  })

  it('sends exactly the credential headers on a Projects request with no legacy key', async () => {
    const { credential, headersFor } = fakeCredential({
      'x-876-service-token': 'tok_projects',
    })
    resetServiceCredentialForTest(credential)

    await createProjectsOperatorClient(config).projects.list('org_test_123')

    expect(headersFor).toHaveBeenCalledWith('projects')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const headers = sentHeaders()
    expect(headers.get('x-876-service-token')).toBe('tok_projects')
    expect(headers.get('x-internal-key')).toBeNull()
    expect(headers.get('x-876-api-key')).toBeNull()
  })

  it('maps a Projects credential failure to projects/not-configured without a request', async () => {
    const { credential } = failingCredential()
    resetServiceCredentialForTest(credential)

    const result = await createProjectsOperatorClient(config).projects.list('org_test_123')

    expect(result).toEqual({
      data: null,
      error: { code: 'projects/not-configured', message: expect.any(String) },
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends exactly the credential headers on a Time request with no legacy key', async () => {
    const { credential, headersFor } = fakeCredential({
      'x-876-service-token': 'tok_time',
    })
    resetServiceCredentialForTest(credential)

    await getTimeOperatorClient(config)!.entries.list('org_test_123')

    expect(headersFor).toHaveBeenCalledWith('time')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const headers = sentHeaders()
    expect(headers.get('x-876-service-token')).toBe('tok_time')
    expect(headers.get('x-internal-key')).toBeNull()
    expect(headers.get('x-876-api-key')).toBeNull()
  })

  it('maps a Time credential failure to time/not-configured without a request', async () => {
    const { credential } = failingCredential()
    resetServiceCredentialForTest(credential)

    const result = await getTimeOperatorClient(config)!.entries.list('org_test_123')

    expect(result).toEqual({
      data: null,
      error: { code: 'time/not-configured', message: expect.any(String) },
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
