import { describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'
vi.mock('server-only', () => ({}))
import { createProjectsClient } from '../client.js'

function setup(data: unknown) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
    new Response(JSON.stringify({ data, error: null }), {
      headers: { 'content-type': 'application/json' },
    })
  )
  return {
    fetch,
    client: createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch,
    }),
  }
}

describe('Home dashboard resource', () => {
  it('requests one bounded dashboard projection for the signed-in assignee', async () => {
    const dashboard = {
      object: 'projects.home-dashboard',
      generatedAt: 1700000000,
      summary: {
        mine: 2,
        open: 10,
        dueSoon: 1,
      },
      myIssues: [],
      projects: [],
      recentlyCompleted: {
        windowSeconds: 86400,
        scope: 'mine',
        scopes: [{ value: 'mine', label: 'Mine', placement: 'tab' }],
        counts: { issues: 0, goals: 0, releases: 0, agents: 0, people: 0 },
        rows: [],
      },
    }
    const { client, fetch } = setup(dashboard)
    const controller = new AbortController()
    const signal = controller.signal

    const result = await client.homeDashboard.retrieve(
      'org/1',
      { assigneeUserId: 'user 1', completedScope: 'mine' },
      { signal }
    )

    expect(result.error).toBeNull()
    expect(result.data).toEqual(dashboard)
    const url = new URL(String(fetch.mock.calls[0][0]))
    expect(url.pathname).toBe('/v1/organizations/org%2F1/home-dashboard')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      assigneeUserId: 'user 1',
      completedScope: 'mine',
    })
    expect(fetch.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal)
    controller.abort()
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
  })

  it('accepts every row type and rejects the old row shape', async () => {
    const issue = {
      id: 'iss_1',
      identifier: 'PROJ-1',
      title: 'Home',
      completedAt: 1,
    }
    const base = {
      project: { id: 'prj_1', key: 'PROJ', name: 'Projects' },
      completedAt: 1,
      attribution: {
        people: [],
        peopleCount: 0,
        models: [{ key: 'model-1', name: 'Model' }],
        modelCount: 1,
        team: null,
        teamCount: 0,
      },
    }
    const dashboard = (rows: unknown[]) => ({
      object: 'projects.home-dashboard',
      generatedAt: 1700000000,
      summary: { mine: 0, open: 0, dueSoon: 0 },
      myIssues: [],
      projects: [],
      recentlyCompleted: {
        windowSeconds: 86400,
        scope: 'everyone',
        scopes: [{ value: 'everyone', label: 'Everyone', placement: 'tab' }],
        counts: { issues: 4, goals: 0, releases: 0, agents: 4, people: 0 },
        rows,
      },
    })
    const retrieve = (rows: unknown[]) =>
      setup(dashboard(rows)).client.homeDashboard.retrieve('org_1', {
        assigneeUserId: 'user_1',
      })

    const accepted = await retrieve([
      { ...base, type: 'issue', key: 'issue:iss_1', issue },
      {
        ...base,
        type: 'rollup',
        key: 'goal:goal_1',
        goal: { id: 'goal_1', key: 'G-1', name: 'Goal' },
        count: 3,
        issues: [issue, issue, issue],
      },
      {
        ...base,
        type: 'goal',
        key: 'goal-completed:goal_2',
        goal: { id: 'goal_2', key: 'G-2', name: 'Done goal' },
        issueCount: 16,
      },
      {
        ...base,
        type: 'release',
        key: 'release:rel_1',
        releaseId: 'rel_1',
        name: 'Projects 1.2.0',
        version: '1.2.0',
      },
    ])
    expect(accepted.error).toBeNull()
    expect(accepted.data?.recentlyCompleted.rows).toHaveLength(4)

    const old = await retrieve([
      { ...base, kind: 'issue', actor: null, count: 1, issues: [issue] },
    ])
    expect(old.error?.code).toBe('projects/invalid-response')
  })

  it('accepts a day or seven days as the window, and nothing else', async () => {
    const retrieve = (windowSeconds: number) =>
      setup({
        object: 'projects.home-dashboard',
        generatedAt: 1700000000,
        summary: { mine: 0, open: 0, dueSoon: 0 },
        myIssues: [],
        projects: [],
        recentlyCompleted: {
          windowSeconds,
          scope: 'everyone',
          scopes: [],
          counts: {
            issues: 0,
            goals: 0,
            releases: 0,
            agents: 0,
            people: 0,
          },
          rows: [],
        },
      }).client.homeDashboard.retrieve('org_1', { assigneeUserId: 'user_1' })

    expect((await retrieve(604800)).error).toBeNull()
    expect((await retrieve(3600)).error?.code).toBe('projects/invalid-response')
  })

  it('rejects an invalid issue summary', async () => {
    const { client } = setup({
      object: 'projects.home-dashboard',
      generatedAt: 1700000000,
      summary: {
        mine: 0,
        open: 0,
        dueSoon: 0,
      },
      myIssues: [{ id: 'invalid' }],
      projects: [],
      recentlyCompleted: {
        windowSeconds: 86400,
        scope: 'mine',
        scopes: [{ value: 'mine', label: 'Mine', placement: 'tab' }],
        counts: { issues: 0, goals: 0, releases: 0, agents: 0, people: 0 },
        rows: [],
      },
    })

    expect(
      (
        await client.homeDashboard.retrieve('org_1', {
          assigneeUserId: 'user_1',
        })
      ).error?.code
    ).toBe('projects/invalid-response')
  })
})
