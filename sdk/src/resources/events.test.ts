import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { eventListSchema } from '../types.js'
import { createEventsResource } from './events.js'

import { testCredential } from '../test-credential.js'

describe('events resource', () => {
  const resource = createEventsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('scopes the event list to a project', async () => {
    await resource.list('org 1', { projectId: 'prj_1' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/events?projectId=prj_1',
        signal: undefined,
      },
      eventListSchema
    )
  })
})
