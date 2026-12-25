import { encodeFilterParam, issueViews } from '@876/projects/views'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { testIssue } from './issue-fixture'

const api = vi.hoisted(() => ({
  issues: vi.fn(),
  claims: vi.fn(),
  views: vi.fn(),
  counts: vi.fn(),
  preferences: vi.fn(),
  access: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issues: { list: api.issues },
    agentSessions: { claims: api.claims },
    listViews: { list: api.views, counts: api.counts },
  },
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'usr_1' }),
}))
vi.mock('@/lib/auth/access-context', () => ({
  resolveAccessContext: async () => ({
    status: 'ok',
    context: { permissions: [] },
  }),
  canAccess: api.access,
  canAccessModule: () => true,
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: async () => ({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  }),
}))
vi.mock('@/lib/personalization/view-preference-store', () => ({
  readPersonalViews: api.preferences,
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: async () => ({ labels: {}, error: null }),
}))
vi.mock('@/lib/clients/workspace', () => ({ getWorkspace: vi.fn() }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}))

import { GET as listRoute } from '@/app/api/issues/route'
import { GET as countsRoute } from '@/app/api/list-views/counts/route'

import { serveIssueRows } from './issue-list-data'

const ok = <T>(data: T) => ({ data, error: null })
const otherProject = {
  logic: 'or' as const,
  conditions: [
    { field: 'project', operator: 'has-any' as const, value: ['prj_other'] },
    { field: 'title', operator: 'is-not-empty' as const },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  api.issues.mockResolvedValue(ok({ data: [testIssue(1)], has_more: false }))
  api.claims.mockResolvedValue(ok({ claims: [] }))
  api.views.mockResolvedValue(ok({ data: [] }))
  api.counts.mockResolvedValue(ok({ object: 'view_counts', data: [] }))
  api.preferences.mockResolvedValue(ok({ views: {} }))
  api.access.mockReturnValue(true)
})

describe('the first page of an Issue list', () => {
  it('opens on the active Issues, or on the view the person chose', async () => {
    await (
      await serveIssueRows({ kind: 'issues', searchParams: {} })
    ).rows
    expect(api.issues.mock.lastCall![1]).toMatchObject({
      view: 'system:active',
    })

    api.preferences.mockResolvedValue(
      ok({
        views: {
          'projects.issues': {
            defaultViewRef: 'system:mine',
            favoriteViewRefs: [],
          },
        },
      })
    )
    await (
      await serveIssueRows({ kind: 'issues', searchParams: {} })
    ).rows
    expect(api.issues.mock.lastCall![1]).toMatchObject({
      view: 'system:mine',
      actorUserId: 'usr_1',
    })
  })

  it('stays in its project whatever the address and the filter ask for', async () => {
    const filter = encodeFilterParam(otherProject)
    await (
      await serveIssueRows({
        kind: 'issues',
        scope: { project: 'prj_1' },
        searchParams: { view: 'system:all', filter, project: 'prj_other' },
      })
    ).rows
    expect(api.issues.mock.lastCall![1]).toMatchObject({
      project: 'prj_1',
      filter: otherProject,
    })
  })

  it('leaves an address it cannot read to the page, and never drops the filter', async () => {
    for (const searchParams of [{ filter: 'broken' }, { ctx: 'long-filter' }]) {
      const served = await serveIssueRows({ kind: 'issues', searchParams })
      expect(served.rows).toBeNull()
    }
    expect(api.issues).not.toHaveBeenCalled()
  })

  it('shows who works on an Issue, and the rows without it when that cannot be read', async () => {
    const claim = { issueId: 'iss_1', harness: 'claude' }
    api.claims.mockResolvedValueOnce(ok({ claims: [claim] }))
    const first = await serveIssueRows({ kind: 'issues', searchParams: {} })
    expect((await first.rows)!.data!.data[0]!.claims).toEqual([claim])

    api.claims.mockRejectedValueOnce(new Error('down'))
    const second = await serveIssueRows({ kind: 'issues', searchParams: {} })
    expect((await second.rows)!.data!.data).toHaveLength(1)
  })

  it('answers a failed read as an error, not as a crash of the page', async () => {
    api.issues.mockRejectedValue(new Error('down'))
    const served = await serveIssueRows({ kind: 'issues', searchParams: {} })
    expect((await served.rows)!.error).toMatchObject({ code: 'request/failed' })
  })
})

describe('GET /api/issues', () => {
  const call = (query: Record<string, string>) =>
    listRoute(
      new Request(`https://p.test/api/issues?${new URLSearchParams(query)}`)
    )

  it.each(issueViews.systemViews.map((view) => view.id))(
    'sends the standard view %s by its own name, with nothing added',
    async (id) => {
      const response = await call({ view: `system:${id}`, limit: '20' })
      expect(response.status).toBe(200)
      const { view, filter, sort, limit, project } =
        api.issues.mock.lastCall![1]
      expect({ view, filter, sort, limit, project }).toEqual({
        view: `system:${id}`,
        limit: 20,
      })
    }
  )

  it('refuses a filter that does not decode instead of listing everything', async () => {
    expect((await call({ filter: 'broken' })).status).toBe(400)
    expect((await call({ limit: '5000' })).status).toBe(400)
    expect(api.issues).not.toHaveBeenCalled()
  })

  it('keeps rows and counts inside the record the list names', async () => {
    const filter = encodeFilterParam(otherProject)
    await call({ project: 'prj_1', filter })
    expect(api.issues.mock.lastCall![1]).toMatchObject({ project: 'prj_1' })
    await countsRoute(
      new Request(
        `https://p.test/api/list-views/counts?${new URLSearchParams({
          resource: 'projects.issues',
          views: 'system:active',
          project: 'prj_1',
        })}`
      )
    )
    expect(api.counts.mock.lastCall![2]).toMatchObject({
      scope: { project: 'prj_1' },
    })
  })
})
