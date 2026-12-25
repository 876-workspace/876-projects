import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import {
  deletedSchema,
  timeEntryListSchema,
  timeEntrySchema,
} from '../types.js'
import { createTimeEntriesResource } from './time-entries.js'

import { testCredential } from '../test-credential.js'

describe('time entries resource', () => {
  const resource = createTimeEntriesResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('lists entries with filter query params', async () => {
    await resource.list('org 1', {
      userId: 'usr_1',
      projectId: 'prj_1',
      billable: true,
      approvalStatus: 'draft',
    })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/time-entries?userId=usr_1&projectId=prj_1&billable=true&approvalStatus=draft',
        signal: undefined,
      },
      timeEntryListSchema
    )
  })

  it('updates an entry with the acting owner', async () => {
    await resource.update('org 1', 'tme_1', 'usr_1', { note: 'Deep work' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'PATCH',
        path: '/v1/organizations/org%201/time-entries/tme_1',
        body: { note: 'Deep work', userId: 'usr_1' },
      }),
      timeEntrySchema
    )
  })

  it('deletes an entry scoped to its owner', async () => {
    await resource.delete('org 1', 'tme_1', 'usr_1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org%201/time-entries/tme_1?userId=usr_1',
        signal: undefined,
      },
      deletedSchema
    )
  })
})
