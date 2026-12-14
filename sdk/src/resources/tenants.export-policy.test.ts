import { describe, expect, it, vi } from 'vitest'
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { createTenantsResource } from './tenants.js'

vi.mock('../request.js', () => ({ request: vi.fn() }))

describe('Workspace export policy SDK', () => {
  it('uses a tenant-qualified policy route for reads, updates and permission checks', async () => {
    const client = createTenantsResource(buildRuntime({
      baseUrl: 'http://localhost:4030', credential: testCredential().credential,
    }))
    const path = '/v1/tenants/org%2Fa/export-policy'
    await client.readExportPolicy('org/a')
    await client.updateExportPolicy('org/a', 'admins-only')
    await client.checkExportPolicy('org/a')
    expect(vi.mocked(request).mock.calls.map((call) => call[1])).toEqual([
      expect.objectContaining({ method: 'GET', path }),
      expect.objectContaining({ method: 'PUT', path, body: { policy: 'admins-only' } }),
      expect.objectContaining({ method: 'GET', path: `${path}/check` }),
    ])
  })
})
