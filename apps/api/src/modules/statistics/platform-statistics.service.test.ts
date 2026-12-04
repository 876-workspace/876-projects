import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  countIssuesCreated: vi.fn(),
  countActiveProjects: vi.fn(),
  countExecutionsRecorded: vi.fn(),
  countActiveOrganizations: vi.fn(),
  countActiveUsers: vi.fn(),
}))

vi.mock('./platform-statistics.repository.js', () => mocks)
vi.mock('../../platform/logger.js', () => ({
  getLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }),
}))

import { projectsMetricRegistry } from '@876/projects/metrics'
import {
  listPlatformDefinitions,
  platformCounters,
  queryPlatformMetrics,
} from './platform-statistics.service.js'

const scope = { type: 'platform' } as const

async function query(metrics: { key: string; compare?: 'previous-period' }[]) {
  const result = await queryPlatformMetrics({ scope, metrics })
  if (result.error) throw new Error(result.error.code)
  return result.data.data
}

beforeEach(() => {
  vi.clearAllMocks()
  for (const mock of Object.values(mocks)) mock.mockResolvedValue(4)
})

describe('queryPlatformMetrics', () => {
  it('answers a flow count over the default period with its window', async () => {
    mocks.countActiveUsers.mockResolvedValue(9)
    const [result] = await query([{ key: 'users-active' }])

    expect(result).toMatchObject({
      status: 'ok',
      key: 'users-active',
      unit: 'count',
      temporal: 'flow',
      granularity: null,
      groups: [
        {
          currency: null,
          value: '9',
          previous: null,
          series: null,
          breakdown: null,
        },
      ],
    })
    const window = mocks.countActiveUsers.mock.calls[0]![0]
    expect(window.to).toBeGreaterThan(window.from)
  })

  it('calculates the comparison period when asked', async () => {
    mocks.countExecutionsRecorded
      .mockResolvedValueOnce(10)
      .mockResolvedValueOnce(5)
    const [result] = await query([
      { key: 'executions-recorded', compare: 'previous-period' },
    ])

    expect(result).toMatchObject({
      status: 'ok',
      groups: [{ value: '10', previous: '5' }],
    })
    expect(mocks.countExecutionsRecorded).toHaveBeenCalledTimes(2)
  })

  it('answers a snapshot count without a window', async () => {
    mocks.countActiveProjects.mockResolvedValue(3)
    const [result] = await query([{ key: 'projects-active' }])

    expect(result).toMatchObject({
      status: 'ok',
      window: { kind: 'as-of' },
      groups: [{ value: '3' }],
    })
    expect(mocks.countActiveProjects).toHaveBeenCalled()
  })

  it('refuses a metric that has no platform scope, without calculating it', async () => {
    const [result] = await query([{ key: 'issues-open' }])
    expect(result).toMatchObject({
      status: 'unavailable',
      error: { code: 'metrics/invalid-request' },
    })
    expect(Object.values(mocks).every((mock) => !mock.mock.calls.length)).toBe(
      true
    )
  })

  it('never fails the batch when one calculation fails', async () => {
    mocks.countActiveOrganizations.mockRejectedValue(new Error('db'))
    const results = await query([
      { key: 'organizations-active' },
      { key: 'issues-created' },
    ])

    expect(results[0]).toMatchObject({
      status: 'unavailable',
      error: { code: 'metrics/failed' },
    })
    expect(results[1]).toMatchObject({ status: 'ok' })
  })
})

describe('platform metrics', () => {
  it('has a calculation for every platform definition, and nothing else', () => {
    const keys = listPlatformDefinitions().map((definition) => definition.key)
    expect(Object.keys(platformCounters).sort()).toEqual([...keys].sort())
  })

  it('lists counts only, with no dimension to break down by', () => {
    for (const definition of listPlatformDefinitions()) {
      expect(definition.unit).toBe('count')
      expect(projectsMetricRegistry.get(definition.key)?.scopes).toContain(
        'platform'
      )
      expect(
        definition.dimensions.some((dimension) =>
          /organi[sz]ation/.test(dimension.key)
        )
      ).toBe(false)
    }
  })
})
