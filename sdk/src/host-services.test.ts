import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { createProjectsClient } from './client.js'
import { createProjectsServiceCredential } from './service-credential.js'
import { testCredential } from './test-credential.js'
import { filesCreateReadUrlArgsSchema } from './host-contracts/storage.js'

describe('Projects host service boundary', () => {
  it('keeps session authority and organization on a Projects-only request', async () => {
    const upstreamError = {
      code: 'organization/forbidden',
      message: 'Access denied.',
    }
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(Response.json({ data: null, error: upstreamError }))
    const credential = testCredential()
    const client = createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: credential.credential,
      fetch,
    })
    const result = await client.host
      .withContext({
        accessToken: 'user-token',
        organizationId: 'org_1',
        requestId: 'request-1',
      })
      .workspace.appMemberships.create('org_1', {
        app_id: 'app_1',
        membership_id: 'member_1',
      })
    expect(result).toEqual({ data: null, error: upstreamError })
    const [url, init] = fetch.mock.calls[0]!
    expect(String(url)).toBe(
      'https://projects.test/v1/host/workspace/app-memberships/create'
    )
    const headers = new Headers(init?.headers)
    expect(headers.get('x-projects-user-token')).toBe('user-token')
    expect(headers.get('x-projects-organization-id')).toBe('org_1')
    expect(headers.get('x-request-id')).toBe('request-1')
    expect(headers.get('x-876-service-token')).toBe('tok_test_projects')
    expect(credential.headersFor).toHaveBeenCalledWith('projects')
  })

  it.each([401, 403, 404, 500])(
    'preserves {data:null,error} for host responses with HTTP %i',
    async (status) => {
      const error = { code: 'organization/forbidden', message: 'Nope.' }
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(Response.json({ data: null, error }, { status }))
      const client = createProjectsClient({
        baseUrl: 'https://projects.test',
        credential: testCredential().credential,
        fetch,
      })
      const result = await client.host
        .withContext({ accessToken: 'user-token', organizationId: 'org_1' })
        .workspace.appMemberships.create('org_1', {
          app_id: 'app_1',
          membership_id: 'member_1',
        })
      expect(result).toEqual({ data: null, error })
    }
  )

  it('validates Storage results and preserves private read URLs', async () => {
    const data = {
      object: 'read_url',
      url: 'https://objects.test/signed',
      expires_at: 123,
    }
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(Response.json({ data, error: null }))
    const client = createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch,
    })
    const caller = { sourceAppId: '876-projects', actorOrgId: 'org_1' }
    expect(
      await client.host.storage.files.createReadUrl('file_1', caller)
    ).toEqual({ data, error: null })
    const [, init] = fetch.mock.calls[0]!
    expect(
      filesCreateReadUrlArgsSchema.parse(JSON.parse(String(init?.body)))
    ).toEqual(['file_1', caller])
    fetch.mockResolvedValueOnce(
      Response.json({ data: { url: 123 }, error: null })
    )
    expect(
      (await client.host.storage.files.createReadUrl('file_1', caller)).error
        ?.code
    ).toBe('projects/invalid-response')
  })

  it('retrieves typed billing capability data from the Projects API', async () => {
    const data = {
      projections: false,
      externalBilling: false,
      projectInvoiceDrafts: true,
    }
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(Response.json({ data, error: null }))
    const client = createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch,
    })
    expect(await client.host.billing.capabilities()).toEqual({
      data,
      error: null,
    })
    expect(String(fetch.mock.calls[0]?.[0])).toBe(
      'https://projects.test/v1/host/billing/capabilities'
    )
  })

  it('exchanges the presented service key only at Projects', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      Response.json({
        data: {
          object: 'service-token',
          accessToken: 'token',
          tokenType: 'Bearer',
          expiresIn: 300,
          expiresAt: Math.floor(Date.now() / 1000) + 300,
          audience: 'projects',
          scopes: ['projects.platform.manage'],
          organizationId: null,
        },
        error: null,
      })
    )
    const credential = createProjectsServiceCredential({
      secretKey: '876_sk_test_host_secret',
      baseUrl: 'https://projects.test',
      fetch,
    })
    expect((await credential.headersFor('projects')).error).toBeNull()
    expect(String(fetch.mock.calls[0]?.[0])).toBe(
      'https://projects.test/service-tokens'
    )
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toEqual({
      audience: 'projects',
    })
  })
})
