import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'

vi.mock('server-only', () => ({}))

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { createReportsResource } from './reports.js'

const requestMock = vi.mocked(request)
const fetchMock = vi.fn()
const resource = createReportsResource(
  buildRuntime({
    baseUrl: 'http://localhost:4030',
    credential: testCredential().credential,
    fetch: fetchMock,
  })
)
const query = {
  key: 'time-details',
  scope: { type: 'organization' as const },
}
const page = (rows: number[], nextCursor: string | null) => ({
  data: {
    rows: rows.map((id) => ({ cells: { id } })),
    nextCursor,
    hasMore: nextCursor !== null,
  },
  error: null,
})

describe('reports resource', () => {
  beforeEach(() => {
    requestMock.mockReset()
    fetchMock.mockReset()
  })

  it('posts a run query with the acting Membership', async () => {
    await resource.run('org 1', query, { actorMembershipId: 'mem_1' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%201/reports/run',
        body: query,
        signal: undefined,
        headers: { 'x-actor-membership-id': 'mem_1' },
      },
      expect.anything()
    )
  })

  it('lists definitions', async () => {
    await resource.definitions('org_1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/reports/definitions',
        signal: undefined,
      },
      expect.anything()
    )
  })

  it('follows the cursor to read every row', async () => {
    requestMock
      .mockResolvedValueOnce(page([1], 'next') as never)
      .mockResolvedValueOnce(page([2], null) as never)
    const result = await resource.runAll('org_1', query)
    expect(result.data?.rows).toHaveLength(2)
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        body: { ...query, limit: 500, cursor: 'next' },
      }),
      expect.anything()
    )
  })

  it('never returns a partial report when a page fails', async () => {
    const error = { code: 'projects/unavailable', message: 'Down' }
    requestMock
      .mockResolvedValueOnce(page([1], 'next') as never)
      .mockResolvedValueOnce({ data: null, error } as never)
    expect(await resource.runAll('org_1', query)).toEqual({
      data: null,
      error,
    })
  })

  it('downloads the CSV export of a query', async () => {
    fetchMock.mockResolvedValue(new Response('a,b\r\n', { status: 200 }))
    expect(await resource.export('org_1', query)).toEqual({
      data: 'a,b\r\n',
      error: null,
    })
    expect(fetchMock.mock.calls[0]![0]).toBe(
      'http://localhost:4030/v1/organizations/org_1/reports/export?key=time-details&scope=organization'
    )
  })

  it('keeps the service error of a refused export', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          data: null,
          error: { code: 'projects/forbidden', message: 'No' },
        }),
        { status: 403 }
      )
    )
    expect((await resource.export('org_1', query)).error?.code).toBe(
      'projects/forbidden'
    )
  })
})
