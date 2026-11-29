import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from './client.js'
import { createProjectsIntegrationClient } from './integration.js'
import { createProjectsOperatorClient } from './operator.js'
import { createProjectsServiceCredential } from './service-credential.js'
import { failingCredential, testCredential } from './test-credential.js'

const BASE = 'https://projects.example.test'

const sampleProject = {
  object: 'projects.project',
  id: 'prj_1',
  tenantId: 'ten_1',
  name: 'Console App',
  key: 'CONSOLE',
  slug: 'console-app',
  description: 'Console application project',
  leadUserId: 'usr_lead',
  leadMembershipId: null,
  status: 'active',
  health: 'on-track',
  priority: 'none',
  startDatePrecision: 'day',
  targetDatePrecision: 'day',
  revision: 0,
  startDate: 1680000000,
  targetDate: 1700000000,
  nextIssueNumber: 13,
  customerId: null,
  defaultWorkItemTypeId: 'wit_task_1',
  position: 0,
  archivedAt: null,
  createdAt: 1680000000,
  updatedAt: 1690000000,
  memberCount: 2,
  customFields: [],
}

function listResponse() {
  return vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      JSON.stringify({
        data: {
          object: 'list',
          data: [sampleProject],
          has_more: false,
          total_count: 1,
          url: '/v1/organizations/org_1/projects',
        },
        error: null,
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  )
}

describe('projects service credential', () => {
  it('rejects redirects from the configured token exchange URL', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.redirect('https://other.example.test/service-tokens', 307)
    )
    const credential = createProjectsServiceCredential({
      secretKey: '876_sk_private',
      baseUrl: BASE,
      fetch,
    })
    const result = await credential.headersFor('projects')
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      `${BASE}/service-tokens`,
      expect.objectContaining({ redirect: 'manual' })
    )
    expect(result.error?.code).toBe('service-auth/unavailable')
  })

  it.each([402, 502])(
    'describes HTTP %i from the Projects token exchange',
    async (status) => {
      const fetch = vi.fn<typeof globalThis.fetch>(
        async () => new Response('hosting error', { status })
      )
      const client = createProjectsClient({
        baseUrl: BASE,
        credential: createProjectsServiceCredential({
          secretKey: '876_sk_private',
          baseUrl: BASE,
          fetch,
        }),
        fetch,
      })
      const result = await client.projects.list('org_1')
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(result.error).toMatchObject({
        code: 'projects/api-unavailable',
        message: expect.stringContaining(
          `${BASE} is unavailable (${status === 402 ? '402 payment/quota' : status})`
        ),
      })
      expect(result.error?.message).toContain('eight76 login --url <url>')
      expect(result.error?.message).not.toContain('876_sk_private')
    }
  )

  it.each([402, 500, 507])(
    'describes HTTP %i from the Projects API after authentication',
    async (status) => {
      const client = createProjectsOperatorClient({
        baseUrl: BASE,
        credential: testCredential().credential,
        fetch: async () =>
          status === 500
            ? Response.json(
                {
                  data: null,
                  error: {
                    code: 'projects/internal-error',
                    message: 'Something went wrong.',
                  },
                },
                { status }
              )
            : new Response('hosting error', { status }),
      })
      const result = await client.projects.list('org_1')
      expect(result.error).toMatchObject({
        code: 'projects/api-unavailable',
        message: expect.stringContaining(
          `${BASE} is unavailable (${status === 402 ? '402 payment/quota' : status})`
        ),
      })
    }
  )
  it('sends exactly the credential headers for the projects audience', async () => {
    const { credential, headersFor } = testCredential({
      'x-876-service-token': 'tok_exact',
    })
    const fetchMock = listResponse()
    const client = createProjectsClient({
      baseUrl: BASE,
      credential,
      fetch: fetchMock,
    })

    const result = await client.projects.list('org_1')

    expect(result.error).toBeNull()
    expect(headersFor).toHaveBeenCalledWith('projects')
    const headers = fetchMock.mock.calls[0]?.[1]?.headers
    expect(headers).toMatchObject({ 'x-876-service-token': 'tok_exact' })
  })

  it('never sends a legacy static header from any server entrypoint', async () => {
    const serviceFetch = listResponse()
    const operatorFetch = listResponse()
    const options = {
      baseUrl: BASE,
      credential: testCredential().credential,
    } as const

    await createProjectsClient({
      ...options,
      fetch: serviceFetch,
    }).projects.list('org_1')
    await createProjectsOperatorClient({
      ...options,
      fetch: operatorFetch,
    }).projects.list('org_1')

    for (const fetchMock of [serviceFetch, operatorFetch]) {
      const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<
        string,
        string
      >
      expect(headers).not.toHaveProperty('x-internal-key')
      expect(headers).not.toHaveProperty('x-876-service-key')
      expect(headers).not.toHaveProperty('x-876-service-app')
    }
  })

  it('maps a credential failure to projects/not-configured without fetching', async () => {
    const serviceFetch = vi.fn<typeof fetch>()
    const operatorFetch = vi.fn<typeof fetch>()
    const service = createProjectsClient({
      baseUrl: BASE,
      credential: failingCredential().credential,
      fetch: serviceFetch,
    })
    const operator = createProjectsOperatorClient({
      baseUrl: BASE,
      credential: failingCredential().credential,
      fetch: operatorFetch,
    })

    const serviceResult = await service.projects.list('org_1')
    const operatorResult = await operator.projects.list('org_1')

    for (const result of [serviceResult, operatorResult]) {
      expect(result).toEqual({
        data: null,
        error: {
          code: 'projects/not-configured',
          message:
            'The Projects client is not configured. Credential failure: service-auth/not-configured.',
          details: { credentialError: 'service-auth/not-configured' },
        },
      })
    }
    expect(serviceFetch).not.toHaveBeenCalled()
    expect(operatorFetch).not.toHaveBeenCalled()
  })

  it('surfaces a sanitized exchange cause without leaking secrets', async () => {
    const headersFor = vi.fn(async () => ({
      data: null,
      error: {
        code: 'service-auth/unavailable',
        message: 'Service authentication is temporarily unavailable.',
        details: { cause: 'token exchange failed with status 503' },
      },
    }))
    const client = createProjectsClient({
      baseUrl: BASE,
      credential: { headersFor } as never,
      fetch: vi.fn<typeof fetch>(),
    })
    const result = await client.projects.list('org_1')
    expect(result.error).toEqual({
      code: 'projects/not-configured',
      message:
        'The Projects client is not configured. Credential failure: service-auth/unavailable: token exchange failed with status 503.',
      details: {
        credentialError: 'service-auth/unavailable',
        cause: 'token exchange failed with status 503',
      },
    })
  })

  it('requests headers for the projects audience on every request', async () => {
    const { credential, headersFor } = testCredential()
    const fetchMock = listResponse()
    const client = createProjectsClient({
      baseUrl: BASE,
      credential,
      fetch: fetchMock,
    })

    await client.projects.list('org_1')
    await client.projects.list('org_1')

    expect(headersFor).toHaveBeenCalledTimes(2)
    expect(headersFor).toHaveBeenCalledWith('projects')
  })

  it('keeps the external integration token on its bearer header', async () => {
    const { credential, headersFor } = testCredential()
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: [], error: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    )
    const client = createProjectsIntegrationClient({
      baseUrl: BASE,
      credential,
      token: 'intc_1.secret',
      fetch: fetchMock,
    })

    await client.webhookEndpoints.list()

    expect(headersFor).not.toHaveBeenCalled()
    const headers = fetchMock.mock.calls[0]?.[1]?.headers
    expect(headers).toMatchObject({ authorization: 'Bearer intc_1.secret' })
  })
})
