import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { create876AdminClient } from './admin/client.js'
import { create876BillingIntegrationClient } from './integration/client.js'
import { create876BillingServerClient } from './server/client.js'
import { failingCredential, testCredential } from './test-credential.js'

const BASE = 'https://billing.example.test'

function appsListResponse() {
  return vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      data: { object: 'list', data: [] },
      error: null,
    })
  )
}

describe('billing service credential', () => {
  it('sends exactly the credential headers for the billing audience', async () => {
    const { credential, headersFor } = testCredential({
      'x-876-service-token': 'tok_exact',
    })
    const fetchMock = appsListResponse()
    const admin = create876AdminClient({
      baseUrl: BASE,
      credential,
      fetch: fetchMock,
    })

    const result = await admin.stats.apps.list()

    expect(result.error).toBeNull()
    expect(headersFor).toHaveBeenCalledWith('billing')
    const headers = fetchMock.mock.calls[0]?.[1]?.headers
    expect(headers).toMatchObject({ 'x-876-service-token': 'tok_exact' })
  })

  it('never sends a legacy static header from any server entrypoint', async () => {
    const adminFetch = appsListResponse()
    const integrationFetch = appsListResponse()
    const serverFetch = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ data: { ok: true }, error: null })
    )
    const options = {
      baseUrl: BASE,
      credential: testCredential().credential,
    } as const

    await create876AdminClient({ ...options, fetch: adminFetch }).stats.apps.list()
    await create876BillingIntegrationClient({ ...options, fetch: integrationFetch }).customers.list('org_1')
    await create876BillingServerClient({ ...options, fetch: serverFetch }).request({
      path: '/api/v1/customers',
    })

    for (const fetchMock of [adminFetch, integrationFetch, serverFetch]) {
      const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>
      expect(headers).not.toHaveProperty('x-internal-key')
      expect(headers).not.toHaveProperty('x-876-api-key')
      expect(headers).not.toHaveProperty('x-876-service-key')
      expect(headers).not.toHaveProperty('x-876-service-app')
    }
  })

  it('maps a credential failure to the tier not-configured code without fetching', async () => {
    const adminFetch = vi.fn<typeof fetch>()
    const integrationFetch = vi.fn<typeof fetch>()
    const serverFetch = vi.fn<typeof fetch>()
    const admin = create876AdminClient({
      baseUrl: BASE,
      credential: failingCredential().credential,
      fetch: adminFetch,
    })
    const integration = create876BillingIntegrationClient({
      baseUrl: BASE,
      credential: failingCredential().credential,
      fetch: integrationFetch,
    })
    const server = create876BillingServerClient({
      baseUrl: BASE,
      credential: failingCredential().credential,
      fetch: serverFetch,
    })

    const adminResult = await admin.stats.apps.list()
    const integrationResult = await integration.customers.list('org_1')
    const serverResult = await server.request({ path: '/api/v1/customers' })

    expect(adminResult.error?.code).toBe('billing/admin-not-configured')
    expect(integrationResult.error?.code).toBe('billing/integration-not-configured')
    expect(serverResult.error?.code).toBe('billing/admin-not-configured')
    expect(adminFetch).not.toHaveBeenCalled()
    expect(integrationFetch).not.toHaveBeenCalled()
    expect(serverFetch).not.toHaveBeenCalled()
  })

  it('requests headers for the billing audience on every request', async () => {
    const { credential, headersFor } = testCredential()
    const fetchMock = appsListResponse()
    const admin = create876AdminClient({
      baseUrl: BASE,
      credential,
      fetch: fetchMock,
    })

    await admin.stats.apps.list()
    await admin.stats.apps.list()

    expect(headersFor).toHaveBeenCalledTimes(2)
    expect(headersFor).toHaveBeenCalledWith('billing')
  })

  it('prefers a delegated OAuth token without calling the credential', async () => {
    const { credential, headersFor } = testCredential()
    const fetchMock = appsListResponse()
    const integration = create876BillingIntegrationClient({
      baseUrl: BASE,
      credential,
      accessToken: 'oauth-access-token',
      fetch: fetchMock,
    })

    await integration.customers.list('org_1')

    expect(headersFor).not.toHaveBeenCalled()
    const headers = fetchMock.mock.calls[0]?.[1]?.headers
    expect(headers).toMatchObject({ Authorization: 'Bearer oauth-access-token' })
  })
})
