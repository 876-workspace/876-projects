import { describe, expect, it, vi } from 'vitest'
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { workspaceIdentityResultSchema, workspaceLinkResultSchema } from '../types/workspace-identity.js'
import { createTenantsResource } from './tenants.js'

vi.mock('../request.js', () => ({ request: vi.fn() }))

describe('Tenant workspace identity SDK', () => {
  it('keeps the organization scope and validates each response contract', async () => {
    const tenants = createTenantsResource(buildRuntime({
      baseUrl: 'http://localhost:4030', credential: testCredential().credential,
    }))
    const input = { name: 'Studio', icon: 'star' as const, urlKey: 'studio' }
    const root = '/v1/tenants/org%2Fa'
    await tenants.readWorkspaceIdentity('org/a')
    await tenants.updateWorkspaceIdentity('org/a', input)
    await tenants.resolveWorkspaceLink('org/a', 'old studio')
    expect(vi.mocked(request).mock.calls.map((call) => call.slice(1))).toEqual([
      [expect.objectContaining({ method: 'GET', path: `${root}/workspace-identity` }), workspaceIdentityResultSchema],
      [expect.objectContaining({ method: 'PUT', path: `${root}/workspace-identity`, body: input }), workspaceIdentityResultSchema],
      [expect.objectContaining({ method: 'GET', path: `${root}/workspace-links/old%20studio` }), workspaceLinkResultSchema],
    ])
  })
})
