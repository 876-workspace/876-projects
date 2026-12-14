import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'

function json(data: unknown) {
  return new Response(JSON.stringify({ data, error: null }), {
    headers: { 'content-type': 'application/json' },
  })
}

describe('workspace status update feed API', () => {
  it('uses an encoded workspace scope and transports the keyset cursor, filters and follow requests', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch,
    })
    fetch.mockResolvedValueOnce(json({ items: [], next: 'abc_1' }))
    expect(
      (
        await client.statusUpdates.feed('org / A', {
          mode: 'following',
          teamId: 'team_2',
          health: 'at-risk',
          after: 'abc_z',
        })
      ).data
    ).toEqual({ items: [], next: 'abc_1' })
    const url = new URL(String(fetch.mock.calls[0]![0]))
    expect(url.pathname).toBe(
      '/v1/organizations/org%20%2F%20A/status-update-feed'
    )
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      mode: 'following',
      teamId: 'team_2',
      health: 'at-risk',
      after: 'abc_z',
    })
    const change = {
      subjectType: 'initiative' as const,
      subjectId: 'ini_1',
      following: true,
    }
    fetch.mockResolvedValueOnce(json(change))
    expect(
      (await client.statusUpdates.setFeedFollowing('org / A', change)).data
    ).toEqual(change)
    expect(JSON.parse(String(fetch.mock.calls[1]![1]?.body))).toEqual(change)
  })
})
