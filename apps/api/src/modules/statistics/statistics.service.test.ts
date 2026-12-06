import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  runners: {} as Record<string, ReturnType<typeof vi.fn>>,
}))

vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('./metric-runners.js', () => ({ metricRunners: mocks.runners }))
vi.mock('../../platform/logger.js', () => ({
  getLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }),
}))

import { projectsMetricRegistry } from '@876/projects/metrics'
import { listDefinitions, queryMetrics } from './statistics.service.js'
import { MetricUnavailableError } from './statistics.types.js'

const ALL_MODULES = ['projects', 'issues', 'goals', 'delivery']
const open = { type: 'organization' } as const
const unrestricted = { readable: null, permissions: null }

function runner(key: string, result?: Partial<ReturnType<typeof calc>>) {
  mocks.runners[key] = vi.fn().mockResolvedValue({ ...calc(), ...result })
  return mocks.runners[key]!
}
const calc = () => ({
  value: 7,
  series: null as number[] | null,
  breakdown: null as { key: string; label: string; value: number }[] | null,
})

async function query(
  body: Parameters<typeof queryMetrics>[1],
  modules: readonly string[] = ALL_MODULES,
  access: Parameters<typeof queryMetrics>[3] = unrestricted
) {
  const result = await queryMetrics('org_1', body, modules, access)
  if (result.error) throw new Error(result.error.code)
  return result.data.data
}

beforeEach(() => {
  vi.clearAllMocks()
  for (const key of Object.keys(mocks.runners)) delete mocks.runners[key]
  mocks.resolveTenant.mockResolvedValue({ id: 'ten_1' })
})

describe('queryMetrics', () => {
  it('answers each metric in request order with a count group', async () => {
    const issues = runner('issues-open', {
      value: 12,
      breakdown: [{ key: 'started', label: 'Started', value: 5 }],
    })
    runner('goals-open', { value: 3 })

    const [first, second] = await query({
      scope: { type: 'project', id: 'prj_1' },
      metrics: [
        { key: 'issues-open', breakdown: 'status-category' },
        { key: 'goals-open' },
      ],
    })

    expect(first).toMatchObject({
      object: 'metric-result',
      status: 'ok',
      key: 'issues-open',
      unit: 'count',
      temporal: 'snapshot',
      comparisonWindow: null,
      granularity: null,
      groups: [
        {
          currency: null,
          value: '12',
          previous: null,
          series: null,
          breakdown: [{ key: 'started', label: 'Started', value: '5' }],
        },
      ],
    })
    expect(first).toMatchObject({ window: { kind: 'as-of', timezone: 'UTC' } })
    expect(second).toMatchObject({ key: 'goals-open', status: 'ok' })
    expect(issues).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'ten_1',
        scope: { type: 'project', id: 'prj_1' },
        breakdown: 'status-category',
        window: null,
        spine: null,
        access: null,
        limit: 10,
      })
    )
  })

  it('runs a flow metric with a comparison and a series per bucket', async () => {
    const created = runner('issues-created')
    created
      .mockResolvedValueOnce({ value: 5, series: [2, 0, 3], breakdown: null })
      .mockResolvedValueOnce({ value: 4, series: [1, 1, 2], breakdown: null })

    // Midnight on 2023-11-01 in Jamaica, which is UTC-5 all year.
    const midnight = Date.UTC(2023, 10, 1, 5) / 1000

    const [result] = await query({
      scope: open,
      timezone: 'America/Jamaica',
      metrics: [
        {
          key: 'issues-created',
          window: {
            kind: 'period',
            period: 'custom',
            from: midnight,
            to: midnight + 3 * 86_400,
          },
          compare: 'previous-period',
          granularity: 'day',
        },
      ],
    })

    expect(created).toHaveBeenCalledTimes(2)
    const [current, comparison] = created.mock.calls.map((call) => call[0])
    expect(current.window.to - current.window.from).toBe(3 * 86_400)
    expect(current.spine).toHaveLength(3)
    expect(comparison.window.to).toBe(current.window.from)
    expect(result).toMatchObject({
      status: 'ok',
      temporal: 'flow',
      granularity: 'day',
      window: { kind: 'period', period: 'custom', timezone: 'America/Jamaica' },
      comparisonWindow: { kind: 'period', period: 'custom' },
    })
    if (result?.status !== 'ok') throw new Error('expected ok')
    const group = result.groups[0]!
    expect(group.value).toBe('5')
    expect(group.previous).toBe('4')
    expect(group.series?.map((point) => point.value)).toEqual(['2', '0', '3'])
    expect(group.series?.map((point) => point.previous)).toEqual([
      '1',
      '1',
      '2',
    ])
  })

  it('leaves the previous value empty for buckets outside the compared span', async () => {
    runner('issues-created')
      .mockResolvedValueOnce({ value: 3, series: [1, 2, 0], breakdown: null })
      .mockResolvedValueOnce({ value: 4, series: [4], breakdown: null })
    const now = Math.floor(Date.now() / 1000)
    const today = now - (now % 86_400)

    // The window is still running: one day has elapsed, two are to come.
    const [result] = await query({
      scope: open,
      metrics: [
        {
          key: 'issues-created',
          window: {
            kind: 'period',
            period: 'custom',
            from: today,
            to: today + 3 * 86_400,
          },
          compare: 'previous-period',
          granularity: 'day',
        },
      ],
    })

    if (result?.status !== 'ok') throw new Error('expected ok')
    expect(result.groups[0]!.series?.map((point) => point.previous)).toEqual([
      '4',
      null,
      null,
    ])
  })

  it('uses the metric default period when none is requested', async () => {
    const completed = runner('issues-completed')
    const [result] = await query({
      scope: open,
      metrics: [{ key: 'issues-completed' }],
    })
    expect(result).toMatchObject({
      window: { kind: 'period', period: 'last-30-days' },
    })
    expect(completed.mock.calls[0]![0].window).not.toBeNull()
  })

  it('refuses a project the caller cannot read', async () => {
    runner('issues-open')
    const result = await queryMetrics(
      'org_1',
      {
        scope: { type: 'project', id: 'prj_hidden' },
        metrics: [{ key: 'issues-open' }],
      },
      ALL_MODULES,
      {
        readable: {
          projectIds: ['prj_1'],
          allowShared: false,
          teamIds: undefined,
        },
        permissions: null,
      }
    )
    expect(result.error?.code).toBe('projects/forbidden')
    expect(mocks.runners['issues-open']).not.toHaveBeenCalled()
  })

  it('passes a restricted read scope to the runners', async () => {
    const issues = runner('issues-open')
    const readable = {
      projectIds: ['prj_1'],
      allowShared: true,
      teamIds: ['team_1'],
    }
    await query(
      {
        scope: { type: 'project', id: 'prj_1' },
        metrics: [{ key: 'issues-open' }],
      },
      ALL_MODULES,
      { readable, permissions: null }
    )
    expect(issues.mock.calls[0]![0].access).toEqual(readable)
  })

  it('reports a missing tenant', async () => {
    mocks.resolveTenant.mockResolvedValue(null)
    const result = await queryMetrics(
      'org_1',
      { scope: open, metrics: [{ key: 'issues-open' }] },
      ALL_MODULES,
      unrestricted
    )
    expect(result.error?.code).toBe('projects/tenant-not-found')
  })

  it('marks a metric whose module is off unavailable, not zero', async () => {
    const goals = runner('goals-open')
    runner('issues-open')
    const results = await query(
      { scope: open, metrics: [{ key: 'goals-open' }, { key: 'issues-open' }] },
      ['projects', 'issues']
    )
    expect(results[0]).toMatchObject({
      status: 'unavailable',
      key: 'goals-open',
      error: { code: 'metrics/module-disabled' },
    })
    expect(results[1]).toMatchObject({ status: 'ok' })
    expect(goals).not.toHaveBeenCalled()
  })

  it('marks a metric unavailable when the session lacks its permission', async () => {
    runner('issues-open')
    runner('executions-running')
    const results = await query(
      {
        scope: open,
        metrics: [{ key: 'issues-open' }, { key: 'executions-running' }],
      },
      ALL_MODULES,
      { readable: null, permissions: ['issues.view'] }
    )
    expect(results[0]).toMatchObject({ status: 'ok' })
    expect(results[1]).toMatchObject({
      status: 'unavailable',
      error: { code: 'metrics/forbidden' },
    })
  })

  it('answers an unknown key and an undeclared scope with invalid-request', async () => {
    runner('project-scope')
    const results = await query({
      scope: open,
      metrics: [{ key: 'made-up' }, { key: 'project-scope' }],
    })
    for (const result of results)
      expect(result).toMatchObject({
        status: 'unavailable',
        error: { code: 'metrics/invalid-request' },
      })
    expect(mocks.runners['project-scope']).not.toHaveBeenCalled()
  })

  it.each([
    [
      'a period window on a snapshot',
      { key: 'issues-open', window: { kind: 'period', period: 'today' } },
    ],
    [
      'an inverted custom period',
      {
        key: 'issues-created',
        window: { kind: 'period', period: 'custom', from: 20, to: 10 },
      },
    ],
    [
      'a custom period longer than five years',
      {
        key: 'issues-created',
        window: {
          kind: 'period',
          period: 'custom',
          from: 0,
          to: 6 * 366 * 86_400,
        },
      },
    ],
    [
      'comparison on a snapshot',
      { key: 'issues-open', compare: 'previous-period' },
    ],
    [
      'a comparison that reaches back before 1970',
      {
        key: 'issues-created',
        window: { kind: 'period', period: 'custom', from: 0, to: 86_400 },
        compare: 'previous-period',
      },
    ],
    ['an unknown breakdown', { key: 'issues-open', breakdown: 'colour' }],
    [
      'a snapshot taken in the past',
      { key: 'issues-open', window: { kind: 'as-of', asOf: 1_000 } },
    ],
    [
      'an hourly series over a year',
      {
        key: 'issues-created',
        window: { kind: 'period', period: 'custom', from: 0, to: 366 * 86_400 },
        granularity: 'hour',
      },
    ],
  ] as const)('answers %s with invalid-request', async (_name, request) => {
    runner('issues-open')
    const issues = runner('issues-created')
    const [result] = await query({ scope: open, metrics: [request as never] })
    expect(result).toMatchObject({
      status: 'unavailable',
      error: { code: 'metrics/invalid-request' },
    })
    expect(issues).not.toHaveBeenCalled()
  })

  it('turns a runner error into unavailable, never a zero', async () => {
    mocks.runners['issues-open'] = vi
      .fn()
      .mockRejectedValue(new Error('db down'))
    runner('goals-open')
    const results = await query({
      scope: open,
      metrics: [{ key: 'issues-open' }, { key: 'goals-open' }],
    })
    expect(results[0]).toMatchObject({
      status: 'unavailable',
      error: { code: 'metrics/failed' },
    })
    expect(JSON.stringify(results[0])).not.toContain('"0"')
    expect(results[1]).toMatchObject({ status: 'ok' })
  })

  it('keeps the code of a known unavailable reason', async () => {
    mocks.runners['project-completion'] = vi
      .fn()
      .mockRejectedValue(
        new MetricUnavailableError(
          'metrics/nothing-to-measure',
          'No Issues yet.'
        )
      )
    const [result] = await query({
      scope: { type: 'project', id: 'prj_1' },
      metrics: [{ key: 'project-completion' }],
    })
    expect(result).toMatchObject({
      status: 'unavailable',
      error: { code: 'metrics/nothing-to-measure', message: 'No Issues yet.' },
    })
  })
})

describe('organization queries and platform metrics', () => {
  it('refuses a platform-only metric at organization scope', async () => {
    const [result] = await query({
      scope: open,
      metrics: [{ key: 'users-active' }],
    })
    expect(result).toMatchObject({ status: 'unavailable', key: 'users-active' })
  })
})

describe('listDefinitions', () => {
  it('lists only definitions whose modules are on', () => {
    const all = listDefinitions(ALL_MODULES)
    // Platform-only metrics are not organization metrics.
    const platformOnlyCount = projectsMetricRegistry
      .list()
      .filter((d) => d.scopes.every((scope) => scope === 'platform')).length
    expect(all).toHaveLength(
      projectsMetricRegistry.list().length - platformOnlyCount
    )
    expect(all.some((d) => d.key === 'users-active')).toBe(false)
    const withoutDelivery = listDefinitions(['projects', 'issues', 'goals'])
    expect(withoutDelivery.some((d) => d.category === 'executions')).toBe(false)
    expect(withoutDelivery.some((d) => d.key === 'issues-open')).toBe(true)
    expect(listDefinitions([])).toEqual([])
  })
})
