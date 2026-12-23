import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from '../client.js'

describe('resources: fleet accounts', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
    fetch.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            data: { object: 'fleet_accounts', accounts: [] },
            error: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
    )
  })

  it('reads the accounts without the rest of the fleet', async () => {
    const result = await client.delivery.fleet.accounts('org_1')
    expect(result.data).toEqual({ object: 'fleet_accounts', accounts: [] })
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/fleet/accounts',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('asks for disabled accounts only when told to', async () => {
    await client.delivery.fleet.accounts('org_1', { includeDisabled: true })
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/fleet/accounts?includeDisabled=true',
      expect.anything()
    )
  })
})
