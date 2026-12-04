import type { MetricDefinition, MetricResult } from '@876/projects/metrics'
import { projectsMetricRegistry } from '@876/projects/metrics'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { connectedGateway, textOf } from './gateway/test-support.js'
import { formatMetricResults } from './metric-tools.js'
import { OPERATION_CATALOG } from './operations/catalog.js'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.restoreAllMocks()
  await close?.()
  close = undefined
})

async function gateway() {
  const g = await connectedGateway()
  close = g.close
  return g
}

const window = {
  kind: 'as-of' as const,
  asOf: 1_700_000_000,
  timezone: 'UTC',
}

function ok(
  key: string,
  group: Partial<
    Extract<MetricResult, { status: 'ok' }>['groups'][number]
  > = {},
  extra: Partial<Extract<MetricResult, { status: 'ok' }>> = {}
): MetricResult {
  return {
    object: 'metric-result',
    status: 'ok',
    key,
    unit: 'count',
    temporal: 'snapshot',
    window,
    comparisonWindow: null,
    granularity: null,
    groups: [
      {
        currency: null,
        value: '12',
        previous: null,
        series: null,
        breakdown: null,
        ...group,
      },
    ],
    computedAt: 1_700_000_000,
    dataAsOf: 1_700_000_000,
    ...extra,
  }
}

const unavailable: MetricResult = {
  object: 'metric-result',
  status: 'unavailable',
  key: 'goals-open',
  error: { code: 'metrics/module-disabled', message: 'Goals are off.' },
}

const scope = { type: 'project', id: 'prj_1' }

describe('metric formatting', () => {
  it('shows one line per ok and unavailable result', () => {
    expect(formatMetricResults([ok('issues-open'), unavailable])).toBe(
      'issues-open: 12\ngoals-open: unavailable: Goals are off.'
    )
  })

  it('shows percent from basis points and humanised durations', () => {
    expect(
      formatMetricResults([
        ok('issue-reopen-rate', { value: '1250' }, { unit: 'percent' }),
        ok('issue-cycle-time', { value: '183900' }, { unit: 'duration' }),
        ok('issue-lead-time', { value: '0' }, { unit: 'duration' }),
      ])
    ).toBe(
      'issue-reopen-rate: 12.5%\nissue-cycle-time: 2d 3h\nissue-lead-time: 0s'
    )
  })

  it('shows the change against the comparison', () => {
    expect(
      formatMetricResults([
        ok('issues-completed', { value: '12', previous: '10' }),
        ok('issues-created', { value: '5', previous: '10' }),
        ok('issues-reopened', { value: '3', previous: '0' }),
      ])
    ).toBe(
      'issues-completed: 12 (+20% vs 10)\nissues-created: 5 (-50% vs 10)\nissues-reopened: 3 (was 0)'
    )
  })

  it('indents breakdown rows and series buckets', () => {
    expect(
      formatMetricResults([
        ok('issues-open', {
          breakdown: [{ key: 'high', label: 'High', value: '4' }],
        }),
        ok(
          'issues-created',
          {
            series: [
              {
                start: 1_700_000_000,
                end: 1_700_086_400,
                value: '2',
                previous: null,
              },
            ],
          },
          { granularity: 'day' }
        ),
      ])
    ).toBe('issues-open: 12\n  High: 4\nissues-created: 12\n  2023-11-14: 2')
  })
})

describe('metric operations', () => {
  it('are catalogued as reads', () => {
    for (const id of ['metric.get', 'metric.list'])
      expect(OPERATION_CATALOG[id]).toEqual({ route: 'read', effect: 'read' })
  })

  it('runs the refs as one batch and keeps the compact text', async () => {
    const g = await gateway()
    const query = vi.spyOn(g.operator.metrics, 'query').mockResolvedValue({
      data: { object: 'list', data: [ok('issues-open'), unavailable] },
      error: null,
    })
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'metric',
        refs: ['issues-open', 'goals-open'],
        filter: { scope, compare: 'previous-period' },
      },
    })

    expect(result.isError).not.toBe(true)
    expect(textOf(result)).toBe(
      'metric.get: 2 record(s)\n\nissues-open: 12\ngoals-open: unavailable: Goals are off.'
    )
    expect(query).toHaveBeenCalledTimes(1)
    expect(query.mock.calls[0]![1]).toEqual({
      scope,
      metrics: [
        { key: 'issues-open', compare: 'previous-period' },
        { key: 'goals-open', compare: 'previous-period' },
      ],
    })
  })

  it('refuses 13 keys without calling the API', async () => {
    const g = await gateway()
    const query = vi.spyOn(g.operator.metrics, 'query')
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'metric',
        refs: Array.from({ length: 13 }, (_, i) => `metric-${i}`),
        filter: { scope },
      },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('keys')
    expect(query).not.toHaveBeenCalled()
  })

  it('refuses an unknown filter field instead of ignoring it', async () => {
    const g = await gateway()
    const query = vi.spyOn(g.operator.metrics, 'query')
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'metric',
        refs: ['issues-open'],
        filter: { scope, windw: 'last-30-days' },
      },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('windw')
    expect(query).not.toHaveBeenCalled()
  })

  it('lists every definition, past the default read limit', async () => {
    const g = await gateway()
    const definitions: MetricDefinition[] = [...projectsMetricRegistry.list()]
    vi.spyOn(g.operator.metrics, 'definitions').mockResolvedValue({
      data: { object: 'list', data: definitions },
      error: null,
    })
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'metric', action: 'list' },
    })
    const text = textOf(result)

    expect(definitions.length).toBeGreaterThan(10)
    expect(text).toContain(`metric.list: ${definitions.length} record(s)`)
    for (const definition of definitions)
      expect(text).toContain(`${definition.key} — ${definition.name}`)
  })

  it('describes both actions with one example each', async () => {
    const g = await gateway()
    const describeCall = async (args: Record<string, unknown>) =>
      textOf(
        await g.client.callTool({ name: 'projects_describe', arguments: args })
      )
    const resource = await describeCall({ resource: 'metric' })

    expect(resource).toContain('"resource":"metric","action":"list"')
    expect(resource).toContain('"resource":"metric","action":"get"')
    expect(resource.match(/Example: /g)).toHaveLength(2)
    expect(await describeCall({ resource: 'metric', action: 'get' })).toContain(
      'Example:\nprojects_read {"resource":"metric","action":"get"'
    )
  })
})
