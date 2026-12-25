import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { memberCapacityListSchema } from '../types.js'
import { createCapacityResource } from './capacity.js'

import { testCredential } from '../test-credential.js'

describe('capacity resource', () => {
  const resource = createCapacityResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('lists capacities with an optional user filter', async () => {
    await resource.list('org 1', { userId: 'usr_1' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/capacity?userId=usr_1',
        signal: undefined,
      },
      memberCapacityListSchema
    )
  })
})
