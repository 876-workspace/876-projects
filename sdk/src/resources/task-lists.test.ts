import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { taskListListSchema } from '../types.js'
import { createTaskListsResource } from './task-lists.js'

import { testCredential } from '../test-credential.js'

describe('task-lists resource', () => {
  const resource = createTaskListsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('lists project task lists with an archive opt-in query', async () => {
    await resource.list('org 1', 'prj/1')
    await resource.list('org 1', 'prj/1', { includeArchived: true })

    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/projects/prj%2F1/task-lists',
        signal: undefined,
      },
      taskListListSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/projects/prj%2F1/task-lists?includeArchived=true',
        signal: undefined,
      },
      taskListListSchema
    )
  })
})
