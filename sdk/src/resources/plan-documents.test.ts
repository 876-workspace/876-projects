import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'

const summary = {
  id: 'pdoc_1',
  planId: 'plan/1',
  kind: 'research',
  path: 'research/a question & answer.md',
  title: 'A question',
  byteSize: 5,
  updatedAt: 2,
}

function clientWith(data: unknown) {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () =>
      new Response(JSON.stringify({ data, error: null }), { status: 200 })
  )
  return {
    fetch,
    client: createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch,
    }),
  }
}

describe('Plan documents SDK', () => {

  it('encodes a relative path in the query and parses the body', async () => {
    const { client, fetch } = clientWith({ ...summary, body: 'hello' })
    const result = await client.plans.documents.get(
      'org',
      'plan/1',
      summary.path
    )
    expect(result.data).toEqual({ ...summary, body: 'hello' })
    const url = new URL(String(fetch.mock.calls[0]![0]))
    expect(url.pathname).toBe(
      '/v1/organizations/org/plans/plan%2F1/documents/by-path'
    )
    expect(url.searchParams.get('path')).toBe(summary.path)
  })
})
