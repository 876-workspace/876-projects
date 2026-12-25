import { describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'
vi.mock('server-only', () => ({}))
import { createProjectsClient } from '../client.js'
import { projectsMetricRegistry } from '../metrics/index.js'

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

describe('Metrics resource', () => {
  it('lists the metric definitions of an organization', async () => {
    const definitions = projectsMetricRegistry.list()
    const { client, fetch } = setup({ object: 'list', data: definitions })
    const controller = new AbortController()
    const signal = controller.signal

    const result = await client.metrics.definitions('org/1', { signal })

    expect(result.error).toBeNull()
    expect(result.data?.data).toHaveLength(definitions.length)
    const url = new URL(String(fetch.mock.calls[0][0]))
    expect(url.pathname).toBe('/v1/organizations/org%2F1/metrics/definitions')
    expect(fetch.mock.calls[0][1]?.method).toBe('GET')
    expect(fetch.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal)
    controller.abort()
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
  })

  it('rejects a malformed result', async () => {
    const { client } = setup({
      object: 'list',
      data: [{ object: 'metric-result', status: 'ok', key: 'issues-open' }],
    })

    const result = await client.metrics.query('org_1', {
      scope: { type: 'organization' },
      metrics: [{ key: 'issues-open' }],
    })

    expect(result.error?.code).toBe('projects/invalid-response')
  })
})
