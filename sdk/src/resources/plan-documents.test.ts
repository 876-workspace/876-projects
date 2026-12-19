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
  it.each([undefined, 'research'] as const)(
    'lists documents with kind %s and validates summaries',
    async (kind) => {
      const { client, fetch } = clientWith({ object: 'list', data: [summary] })
      const controller = new AbortController()
      const signal = controller.signal
      const result = await client.plans.documents.list('org 1', 'plan/1', {
        kind,
        signal,
      })
      expect(result.error).toBeNull()
      expect(result.data).toEqual({ object: 'list', data: [summary] })
      const [input, init] = fetch.mock.calls[0]!
      const url = new URL(String(input))
      expect(url.pathname).toBe(
        '/v1/organizations/org%201/plans/plan%2F1/documents'
      )
      expect(url.searchParams.get('kind')).toBe(kind ?? null)
      expect(init?.method).toBe('GET')
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      controller.abort()
      expect(init?.signal?.aborted).toBe(true)
    }
  )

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

  it('rejects an invalid document response', async () => {
    const { client } = clientWith({ ...summary, body: 42 })
    const result = await client.plans.documents.get(
      'org',
      'plan/1',
      summary.path
    )
    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })
})
