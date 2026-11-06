import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import {
  deletedSchema,
  projectDependencyListSchema,
  projectDependencySchema,
} from '../types.js'
import { createProjectDependenciesResource } from './project-dependencies.js'

describe('project-dependencies resource', () => {
  const resource = createProjectDependenciesResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('lists dependencies for a project', async () => {
    await resource.list('org 1', 'prj_1')

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/projects/prj_1/dependencies',
        signal: undefined,
      },
      projectDependencyListSchema
    )
  })

  it('adds a project dependency', async () => {
    await resource.add('org 1', 'prj_1', { blockedByProjectId: 'prj_2' })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%201/projects/prj_1/dependencies',
        body: { blockedByProjectId: 'prj_2' },
        signal: undefined,
      },
      projectDependencySchema
    )
  })

  it('removes a project dependency', async () => {
    await resource.remove('org 1', 'prj_1', 'prjdep_1')

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org%201/projects/prj_1/dependencies/prjdep_1',
        signal: undefined,
      },
      deletedSchema
    )
  })
})
