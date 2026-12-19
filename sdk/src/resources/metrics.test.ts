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

  it('posts a batch query and parses ok and unavailable results', async () => {
    const results = {
      object: 'list',
      data: [
        {
          object: 'metric-result',
          status: 'ok',
          key: 'issues-open',
          unit: 'count',
          temporal: 'snapshot',
          window: { kind: 'as-of', asOf: 1700000000, timezone: 'UTC' },
          comparisonWindow: null,
          granularity: null,
          groups: [
            {
              currency: null,
              value: '12',
              previous: null,
              series: null,
              breakdown: null,
            },
          ],
          computedAt: 1700000000,
          dataAsOf: 1700000000,
        },
        {
          object: 'metric-result',
          status: 'unavailable',
          key: 'goals-open',
          error: { code: 'metrics/module-disabled', message: 'Goals is off.' },
        },
      ],
    }
    const { client, fetch } = setup(results)
    const body = {
      scope: { type: 'project' as const, id: 'prj_1' },
      metrics: [{ key: 'issues-open' }, { key: 'goals-open' }],
    }

    const result = await client.metrics.query('org_1', body)

    expect(result.error).toBeNull()
    expect(result.data).toEqual(results)
    const url = new URL(String(fetch.mock.calls[0][0]))
    expect(url.pathname).toBe('/v1/organizations/org_1/metrics/query')
    expect(fetch.mock.calls[0][1]?.method).toBe('POST')
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual(body)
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

  it('posts a platform query to the platform route', async () => {
    const { client, fetch } = setup({ object: 'list', data: [] })
    const body = {
      scope: { type: 'platform' as const },
      metrics: [{ key: 'users-active' }],
    }

    const result = await client.metrics.platformQuery(body)

    expect(result.error).toBeNull()
    const url = new URL(String(fetch.mock.calls[0][0]))
    expect(url.pathname).toBe('/v1/platform/metrics/query')
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual(body)
  })

  it('lists the platform definitions', async () => {
    const { client, fetch } = setup({ object: 'list', data: [] })

    await client.metrics.platformDefinitions()

    const url = new URL(String(fetch.mock.calls[0][0]))
    expect(url.pathname).toBe('/v1/platform/metrics/definitions')
    expect(fetch.mock.calls[0][1]?.method).toBe('GET')
  })
})
