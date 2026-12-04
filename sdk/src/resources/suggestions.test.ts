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

const response = {
  object: 'projects.next-issue-suggestions',
  data: [
    {
      issue: {
        id: 'iss_1',
        identifier: 'ALP-1',
        title: 'Add the schema',
        priority: 'high',
        projectKey: 'ALP',
      },
      unblocks: 2,
      chain: ['ALP-2', 'ALP-3'],
      reason: 'Unblocks 2 Issues: ALP-2, ALP-3',
    },
  ],
  cycles: [['ALP-4', 'ALP-5']],
}

describe('Suggestions resource', () => {
  it('reads the next Issues of a scope', async () => {
    const { client, fetch } = setup(response)

    const result = await client.suggestions.nextIssues('org/1', {
      scope: 'goal',
      id: 'goal 1',
      limit: 3,
    })

    expect(result.data).toEqual(response)
    const url = new URL(String(fetch.mock.calls[0][0]))
    expect(url.pathname).toBe(
      '/v1/organizations/org%2F1/suggestions/next-issues'
    )
    expect(Object.fromEntries(url.searchParams)).toEqual({
      scope: 'goal',
      id: 'goal 1',
      limit: '3',
    })
    expect(fetch.mock.calls[0][1]?.method).toBe('GET')
  })

  it('refuses a response of another shape', async () => {
    const { client } = setup({ object: 'list', data: [] })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await client.suggestions.nextIssues('org_1', {
      scope: 'user',
      id: 'user_1',
    })

    expect(result.error?.code).toBe('projects/invalid-response')
  })
})
