import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from './client.js'
import { createProjectsServiceClient } from './service-client.js'
import { testCredential } from './test-credential.js'

function mockFetchJson(body: unknown, status = 200) {
  return vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(Response.json(body, { status }))
}

describe('Customers SDK routes', () => {
  it('exposes all Customers resources on both user and service clients', () => {
    const fetch = mockFetchJson({ data: {}, error: null })
    const options = {
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch,
    }
    const client = createProjectsClient(options)
    const serviceClient = createProjectsServiceClient(options)
    const expected = [
      'agreements',
      'approvals',
      'scopeBaselines',
      'changeOrders',
      'changelog',
      'clientRequests',
      'contactAccess',
      'contactPortal',
      'customers',
      'deliverables',
      'documentRegister',
      'engagements',
      'handover',
      'renewals',
    ] as const
    for (const key of expected) {
      expect(client[key]).toBeDefined()
      expect(serviceClient[key]).toBeDefined()
    }
  })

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

  it('routes customers, engagements, handover, renewals, and changelog under /v1/organizations/:orgId/x/customers', async () => {
    const responses = [
      {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/v1/organizations/org_1/x/customers/customers',
      },
      {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/v1/organizations/org_1/x/customers/engagements',
      },
      {
        object: 'projects.handover-checklist',
        engagementId: 'eng_1',
        handoverHash: 'sha256:abc',
        handoverApproval: null,
        summary: {
          total: 0,
          completed: 0,
          pending: 0,
          notApplicable: 0,
          requiredIncomplete: 0,
        },
        items: [],
      },
      {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/v1/organizations/org_1/x/customers/renewals',
      },
      {
        object: 'projects.engagement-changelog',
        engagementId: 'eng_1',
        engagementKey: 'ENG-1',
        engagementName: 'Portal launch',
        generatedAt: 1,
        entries: [],
        hasMore: false,
        totalCount: 0,
      },
      {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/v1/organizations/org_1/x/customers/contact-access',
      },
    ]
    let index = 0
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        Response.json({ data: responses[index++] ?? {}, error: null })
      )
    const client = createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch,
    })

    const results = [
      await client.customers.list('org_1'),
      await client.engagements.list('org_1'),
      await client.handover.getChecklist('org_1', 'eng_1'),
      await client.renewals.list('org_1'),
      await client.changelog.getForEngagement('org_1', 'eng_1'),
      await client.contactAccess.list('org_1'),
    ]
    expect(results).toEqual(responses.map((data) => ({ data, error: null })))

    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      'https://projects.test/v1/organizations/org_1/x/customers/customers',
      'https://projects.test/v1/organizations/org_1/x/customers/engagements',
      'https://projects.test/v1/organizations/org_1/x/customers/engagements/eng_1/handover',
      'https://projects.test/v1/organizations/org_1/x/customers/renewals',
      'https://projects.test/v1/organizations/org_1/x/customers/engagements/eng_1/changelog',
      'https://projects.test/v1/organizations/org_1/x/customers/contact-access',
    ])
  })

  it('preserves a denied document register request and denied portal decision', async () => {
    const forbidden = { code: 'projects/forbidden', message: 'Access denied.' }
    const fetch = mockFetchJson({ data: null, error: forbidden }, 403)
    const client = createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch,
    })
    expect(await client.documentRegister.retrieve('org_1', 'doc_1')).toEqual({
      data: null,
      error: forbidden,
    })
    expect(String(fetch.mock.calls[0]![0])).toBe(
      'https://projects.test/v1/organizations/org_1/x/customers/document-register/doc_1'
    )

    const portalForbidden = {
      code: 'projects/customers-portal-forbidden',
      message: 'This contact is not allowed to do that.',
    }
    const portalFetch = mockFetchJson(
      { data: null, error: portalForbidden },
      403
    )
    const portalClient = createProjectsServiceClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch: portalFetch,
    })
    expect(
      await portalClient.contactPortal.decide('org_1', 'tok_1', 'apr_1', {
        decision: 'approved',
        subjectHash: 'sha256:abc',
      })
    ).toEqual({
      data: null,
      error: portalForbidden,
    })
    expect(String(portalFetch.mock.calls[0]![0])).toBe(
      'https://projects.test/portal/organizations/org_1/x/customers/approvals/apr_1/decide'
    )
  })
})
