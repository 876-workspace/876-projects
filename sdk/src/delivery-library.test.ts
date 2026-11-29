import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from './client.js'
import { testCredential } from './test-credential.js'

describe('Delivery Library SDK routes', () => {
  it('calls organization-scoped catalog and pin routes with service credentials', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        Response.json({
          data: {
            object: 'projects.delivery-library.catalog',
            offerings: [],
            sharedCapabilities: [],
          },
          error: null,
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          data: {
            object: 'projects.delivery-library.project-pins',
            projectId: 'proj_1',
            pinnedResources: [],
            pinIds: [],
          },
          error: null,
        })
      )

    const client = createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch,
    })

    const catalog = await client.deliveryLibrary.getCatalog('org_1', {
      status: 'active',
    })
    expect(catalog).toEqual({
      data: {
        object: 'projects.delivery-library.catalog',
        offerings: [],
        sharedCapabilities: [],
      },
      error: null,
    })

    const [catalogUrl, catalogInit] = fetch.mock.calls[0]!
    expect(String(catalogUrl)).toBe(
      'https://projects.test/v1/organizations/org_1/x/delivery-library/catalog?status=active'
    )
    expect(new Headers(catalogInit?.headers).get('x-876-service-token')).toBe(
      'tok_test_projects'
    )

    const pins = await client.deliveryLibrary.getProjectPins('org_1', 'proj_1')
    expect(pins.error).toBeNull()
    expect(String(fetch.mock.calls[1]![0])).toBe(
      'https://projects.test/v1/organizations/org_1/x/delivery-library/projects/proj_1/pins'
    )
  })

  it('posts a pinned guidance sync to the organization Delivery Library route', async () => {
    const pin = 'a'.repeat(40)
    const input = { channel: 'canary', dryRun: true, commitShaPin: pin } as const
    const sync = {
      object: 'delivery-library-sync', organizationId: 'org_1', repositoryId: 'delivery-library',
      headCommitSha: pin, channel: 'canary', dryRun: true, guidanceAvailable: true,
      guidance: [], counts: { guidanceCreated: 0, guidanceUpdated: 0, guidanceUnchanged: 0 },
    }
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      Response.json({ data: sync, error: null })
    )
    const client = createProjectsClient({
      baseUrl: 'https://projects.test', credential: testCredential().credential, fetch,
    })

    expect(await client.deliveryLibrary.syncLibrary('org_1', input)).toEqual({ data: sync, error: null })
    const [url, request] = fetch.mock.calls[0]!
    expect(String(url)).toBe('https://projects.test/v1/organizations/org_1/x/delivery-library/sync')
    expect(request?.method).toBe('POST')
    expect(JSON.parse(String(request?.body))).toEqual(input)
  })

  it('preserves denied access and billing capability errors without throwing', async () => {
    const forbidden = {
      code: 'projects/forbidden',
      message: 'Insufficient scope for delivery-library operation.',
    }
    const disabled = {
      code: 'projects/module-disabled',
      message: 'Delivery Library is not enabled for this organization.',
    }
    const billingUnavailable = {
      code: 'projects/billing-unavailable',
      message: 'The billing service is currently unavailable.',
    }

    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        Response.json({ data: null, error: forbidden }, { status: 403 })
      )
      .mockResolvedValueOnce(
        Response.json({ data: null, error: disabled }, { status: 403 })
      )
      .mockImplementation(async () =>
        Response.json({ data: null, error: billingUnavailable }, { status: 502 })
      )

    const client = createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch,
    })

    expect(
      await client.deliveryLibrary.createOffering('org_1', {
        name: 'Website',
        kind: 'website',
        description: 'Site build.',
      })
    ).toEqual({ data: null, error: forbidden })

    expect(await client.deliveryLibrary.getCatalog('org_1')).toEqual({
      data: null,
      error: disabled,
    })

    expect(
      await client.deliveryLibrary.previewSelection('org_1', 'esl_1')
    ).toEqual({ data: null, error: billingUnavailable })
  })
})
