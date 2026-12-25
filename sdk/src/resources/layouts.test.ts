import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { layoutListSchema } from '../types.js'
import { createLayoutsResource } from './layouts.js'

import { testCredential } from '../test-credential.js'

describe('layouts resource', () => {
  const resource = createLayoutsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('serializes list filters into the query string', async () => {
    await resource.list('org 1', {
      entity: 'work-item',
      workItemTypeId: 'wit 1',
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/layouts?entity=work-item&workItemTypeId=wit+1',
        signal: undefined,
      },
      layoutListSchema
    )
  })
})
