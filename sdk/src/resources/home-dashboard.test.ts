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
        counts: { total: 0, agents: 0, people: 0 },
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
        counts: { total: 0, agents: 0, people: 0 },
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
