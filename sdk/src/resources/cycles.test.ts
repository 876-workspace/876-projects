import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { cycleListSchema } from '../types.js'
import { createCyclesResource } from './cycles.js'

import { testCredential } from '../test-credential.js'

describe('cycles resource', () => {
  const resource = createCyclesResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('lists cycles with project and status filters', async () => {
    await resource.list('org 1')
    await resource.list('org 1', { projectId: 'prj_1', status: 'active' })

    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/cycles',
        signal: undefined,
      },
      cycleListSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/cycles?projectId=prj_1&status=active',
        signal: undefined,
      },
      cycleListSchema
    )
  })
})
