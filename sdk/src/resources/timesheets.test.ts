import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { timesheetListSchema } from '../types.js'
import { createTimesheetsResource } from './timesheets.js'

import { testCredential } from '../test-credential.js'

describe('timesheets resource', () => {
  const resource = createTimesheetsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('lists timesheets filtered by owner and status', async () => {
    await resource.list('org 1', { userId: 'usr_1', status: 'submitted' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/timesheets?userId=usr_1&status=submitted',
        signal: undefined,
      },
      timesheetListSchema
    )
  })
})
