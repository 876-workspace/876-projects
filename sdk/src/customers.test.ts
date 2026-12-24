import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from './client.js'
import { testCredential } from './test-credential.js'

function mockFetchJson(body: unknown, status = 200) {
  return vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(Response.json(body, { status }))
}

describe('Customers SDK routes', () => {

  it('keeps the contact session in a header on the organization-scoped portal request', async () => {
    const fetch = mockFetchJson({
      data: { contactId: 'con_1', engagements: [] },
      error: null,
    })
    const client = createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch,
    })
    expect(await client.contactPortal.me('org_1', 'contact-token')).toEqual({
      data: { contactId: 'con_1', engagements: [] },
      error: null,
    })
    const [url, init] = fetch.mock.calls[0]!
    const headers = new Headers(init?.headers)
    expect(String(url)).toBe(
      'https://projects.test/portal/organizations/org_1/x/customers/me'
    )
    expect(headers.get('x-contact-session')).toBe('contact-token')
    expect(headers.get('x-876-service-token')).toBe('tok_test_projects')
  })
})
