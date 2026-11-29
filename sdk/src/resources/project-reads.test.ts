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

const provenance = {
  plan: { id: 'pln_1', title: 'Plan' },
  issue: null,
  run: null,
  report: null,
  entity: null,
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

  it('docsReadiness and docsPageProvenance hit the Project sub-routes', async () => {
    const row = {
      current: [],
      'needs-update': [],
      missing: [],
      'awaiting-approval': [],
    }
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'projects.project-docs-readiness',
        projectId: 'prj_1',
        approvalEnabled: false,
        counts: {
          current: 0,
          'needs-update': 0,
          missing: 0,
          'awaiting-approval': 0,
          pendingTotal: 0,
        },
        truncated: false,
        rows: [],
        byReadiness: row,
      })
    )
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'projects.docs-page-provenance',
        projectId: 'prj_1',
        ...provenance,
      })
    )
    const readiness = await client.projects.docsReadiness('org_1', 'prj_1')
    const page = await client.projects.docsPageProvenance(
      'org_1',
      'prj_1',
      'pg 1'
    )
    expect(readiness.data?.truncated).toBe(false)
    expect(page.data?.plan?.id).toBe('pln_1')
    expect(String(fetch.mock.calls[0]?.[0])).toBe(
      'http://projects.test/v1/organizations/org_1/projects/prj_1/docs-readiness'
    )
    expect(String(fetch.mock.calls[1]?.[0])).toBe(
      'http://projects.test/v1/organizations/org_1/projects/prj_1/docs-provenance/pg%201'
    )
  })

  it('issues.traces hits the Issue sub-route', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'projects.issue-traces',
        entityLinks: [],
        planLinks: [],
        runs: [],
        criteriaCount: 2,
        docLinks: [],
      })
    )
    const result = await client.issues.traces('org_1', 'iss_1')
    expect(result.data?.criteriaCount).toBe(2)
    expect(String(fetch.mock.calls[0]?.[0])).toBe(
      'http://projects.test/v1/organizations/org_1/issues/iss_1/traces'
    )
  })

  it('surfaces a denial as an error, not empty data', async () => {
    fetch.mockResolvedValueOnce(errorResponse('projects/forbidden', 403))
    const result = await client.projects.docsReadiness('org_1', 'prj_1')
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/forbidden')
  })
})
