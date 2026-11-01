import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { create876ProjectsClient } from './client.js'
import { create876ProjectsIntegrationClient } from './integration.js'
import { create876ProjectsOperatorClient } from './operator.js'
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
  it('sends exactly the credential headers for the projects audience', async () => {
    const { credential, headersFor } = testCredential({
      'x-876-service-token': 'tok_exact',
    })
    const fetchMock = listResponse()
    const client = create876ProjectsClient({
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

    await create876ProjectsClient({
      ...options,
      fetch: serviceFetch,
    }).projects.list('org_1')
    await create876ProjectsOperatorClient({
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
    const service = create876ProjectsClient({
      baseUrl: BASE,
      credential: failingCredential().credential,
      fetch: serviceFetch,
    })
    const operator = create876ProjectsOperatorClient({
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
          message: 'The Projects client is not configured.',
        },
      })
    }
    expect(serviceFetch).not.toHaveBeenCalled()
    expect(operatorFetch).not.toHaveBeenCalled()
  })

  it('requests headers for the projects audience on every request', async () => {
    const { credential, headersFor } = testCredential()
    const fetchMock = listResponse()
    const client = create876ProjectsClient({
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
    const client = create876ProjectsIntegrationClient({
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
