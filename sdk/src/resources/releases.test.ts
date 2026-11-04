import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { deletedSchema, releaseListSchema, releaseSchema } from '../types.js'
import { createReleasesResource } from './releases.js'

describe('releases resource', () => {
  const resource = createReleasesResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('calls release endpoints correctly', async () => {
    await resource.list('org_1', 'prj_1', { status: 'planned' })
    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/releases?status=planned',
        signal: undefined,
      },
      releaseListSchema
    )

    await resource.create('org_1', 'prj_1', { name: 'v1.0.0' })
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/releases',
        body: { name: 'v1.0.0' },
      },
      releaseSchema
    )

    await resource.retrieve('org_1', 'prj_1', 'rel_1')
    expect(requestMock).toHaveBeenNthCalledWith(
      3,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/releases/rel_1',
        signal: undefined,
      },
      releaseSchema
    )

    await resource.update('org_1', 'prj_1', 'rel_1', { status: 'released' })
    expect(requestMock).toHaveBeenNthCalledWith(
      4,
      expect.anything(),
      {
        method: 'PATCH',
        path: '/v1/organizations/org_1/projects/prj_1/releases/rel_1',
        body: { status: 'released' },
      },
      releaseSchema
    )

    await resource.remove('org_1', 'prj_1', 'rel_1')
    expect(requestMock).toHaveBeenNthCalledWith(
      5,
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org_1/projects/prj_1/releases/rel_1',
      },
      deletedSchema
    )
  })
})
