import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from '../client.js'

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function errorResponse(code: string, status: number) {
  return new Response(
    JSON.stringify({ data: null, error: { code, message: code } }),
    { status, headers: { 'content-type': 'application/json' } }
  )
}

describe('resources — Project read views', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => fetch.mockReset())

  it('portfolio sends filters and cursor and parses the envelope', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'projects.project-portfolio',
        items: [],
        availableTeams: [],
        availableCustomers: [],
        appliedFilters: { v: 1, status: ['active'] },
        truncated: true,
        nextCursor: 'cur_2',
      })
    )
    const result = await client.projects.portfolio('org_1', {
      filters: { v: 1, status: ['active'] },
      cursor: 'cur_1',
    })
    expect(result.error).toBeNull()
    expect(result.data?.nextCursor).toBe('cur_2')
    const url = new URL(String(fetch.mock.calls[0]?.[0]))
    expect(url.pathname).toBe('/v1/organizations/org_1/projects/portfolio')
    expect(JSON.parse(url.searchParams.get('filters') ?? '')).toEqual({
      v: 1,
      status: ['active'],
    })
    expect(url.searchParams.get('cursor')).toBe('cur_1')
  })

  it('activityUnion sends limit and cursor', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'projects.project-activity-union',
        projectId: 'prj_1',
        items: [],
        nextCursor: null,
        hasMore: false,
      })
    )
    const result = await client.projects.activityUnion('org_1', 'prj_1', {
      limit: 25,
      cursor: '1:evt',
    })
    expect(result.data?.hasMore).toBe(false)
    expect(String(fetch.mock.calls[0]?.[0])).toBe(
      'http://projects.test/v1/organizations/org_1/projects/prj_1/activity-union?limit=25&cursor=1%3Aevt'
    )
  })

  it('surfaces a denial as an error, not empty data', async () => {
    fetch.mockResolvedValueOnce(errorResponse('projects/forbidden', 403))
    const result = await client.projects.docsReadiness('org_1', 'prj_1')
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/forbidden')
  })
})
