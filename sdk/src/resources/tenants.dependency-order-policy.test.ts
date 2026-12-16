import { describe, expect, it, vi } from 'vitest'
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { dependencyOrderWarningSchema } from '../types/dependency-order.js'
import { issueSchema } from '../types.js'
import { createTenantsResource } from './tenants.js'

vi.mock('../request.js', () => ({ request: vi.fn() }))

describe('Dependency order policy SDK', () => {
  it('reads and updates the policy on a tenant-qualified route', async () => {
    const client = createTenantsResource(
      buildRuntime({
        baseUrl: 'http://localhost:4030',
        credential: testCredential().credential,
      })
    )
    const path = '/v1/tenants/org%2Fa/dependency-order-policy'
    await client.readDependencyOrderPolicy('org/a')
    await client.updateDependencyOrderPolicy('org/a', 'block')
    expect(vi.mocked(request).mock.calls.map((call) => call[1])).toEqual([
      expect.objectContaining({ method: 'GET', path }),
      expect.objectContaining({
        method: 'PUT',
        path,
        body: { policy: 'block' },
      }),
    ])
  })

  it('keeps the dependency warning on a parsed Issue', () => {
    const warning = dependencyOrderWarningSchema.parse({
      transition: 'start',
      predecessorsByType: {
        'start-to-start': [
          {
            id: 'iss_a',
            identifier: 'PROJ-1',
            title: 'Schema',
            status: 'todo',
            satisfiedWhen: 'completed',
            waitingFor: 'start',
          },
        ],
      },
    })
    const shape = issueSchema.shape.dependencyWarning
    expect(shape.parse(warning)).toEqual(warning)
  })
})
