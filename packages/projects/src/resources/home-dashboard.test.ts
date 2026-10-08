import { describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential'
vi.mock('server-only', () => ({}))
import { create876ProjectsClient } from '../client'

function setup(data: unknown) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
    new Response(JSON.stringify({ data, error: null }), {
      headers: { 'content-type': 'application/json' },
    })
  )
  return {
    fetch,
    client: create876ProjectsClient({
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
        activeRuns: 1,
        activeExecutions: 2,
        blockedRuns: 0,
        verifyingRuns: 0,
        dueSoon: 1,
      },
      activeWork: [],
      activeWorkHasMore: false,
      attention: [],
      myIssues: [],
      projects: [],
      recentOutcomes: [],
    }
    const { client, fetch } = setup(dashboard)
    const signal = new AbortController().signal

    const result = await client.homeDashboard.retrieve(
      'org/1',
      { assigneeUserId: 'user 1', includeDelivery: true },
      { signal }
    )

    expect(result.error).toBeNull()
    expect(result.data).toEqual(dashboard)
    const url = new URL(String(fetch.mock.calls[0][0]))
    expect(url.pathname).toBe('/v1/organizations/org%2F1/home-dashboard')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      assigneeUserId: 'user 1',
      includeDelivery: 'true',
    })
    expect(fetch.mock.calls[0][1]?.signal).toBe(signal)
  })

  it('rejects a dashboard response that includes an invalid active-work row', async () => {
    const { client } = setup({
      object: 'projects.home-dashboard',
      generatedAt: 1700000000,
      summary: {
        mine: 0,
        open: 0,
        activeRuns: 0,
        activeExecutions: 0,
        blockedRuns: 0,
        verifyingRuns: 0,
        dueSoon: 0,
      },
      activeWork: [{ object: 'projects.active-delivery-work' }],
      activeWorkHasMore: false,
      attention: [],
      myIssues: [],
      projects: [],
      recentOutcomes: [],
    })

    expect(
      (await client.homeDashboard.retrieve('org_1', {
        assigneeUserId: 'user_1',
        includeDelivery: false,
      })).error?.code
    ).toBe('projects/invalid-response')
  })
})
