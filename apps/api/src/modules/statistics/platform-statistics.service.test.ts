import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  countIssuesCreated: vi.fn(),
  countActiveProjects: vi.fn(),
  countExecutionsRecorded: vi.fn(),
  countActiveOrganizations: vi.fn(),
  countActiveUsers: vi.fn(),
  queryPlatformAiExecutions: vi.fn(),
  queryPlatformAiOrganizationsByModel: vi.fn(),
  queryPlatformAiApiEquivalentCost: vi.fn(),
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

async function query(
  metrics: {
    key: string
    compare?: 'previous-period'
    breakdown?: string
    limit?: number
  }[]
) {
  const result = await queryPlatformMetrics({ scope, metrics })
  if (result.error) throw new Error(result.error.code)
  return result.data.data
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.countIssuesCreated.mockResolvedValue(4)
  mocks.countActiveProjects.mockResolvedValue(4)
  mocks.countExecutionsRecorded.mockResolvedValue(4)
  mocks.countActiveOrganizations.mockResolvedValue(4)
  mocks.countActiveUsers.mockResolvedValue(4)
  mocks.queryPlatformAiExecutions.mockResolvedValue([
    {
      currency: null,
      value: '14',
      breakdown: [{ key: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', value: '14' }],
    },
  ])
  mocks.queryPlatformAiOrganizationsByModel.mockResolvedValue([
    {
      currency: null,
      value: '5',
      breakdown: [{ key: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', value: '5' }],
    },
  ])
  mocks.queryPlatformAiApiEquivalentCost.mockResolvedValue([
    {
      currency: 'USD',
      value: '1850',
      breakdown: [{ key: 'anthropic', label: 'Anthropic', value: '1850' }],
    },
  ])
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

  it('answers platform AI breakdowns with catalog labels and no tenant identifiers', async () => {
    const [execs, byModel, cost] = await query([
      { key: 'ai-executions-platform', breakdown: 'model' },
      { key: 'ai-organizations-by-model', breakdown: 'model' },
      { key: 'ai-api-equivalent-cost-platform', breakdown: 'model-developer' },
    ])

    expect(execs).toMatchObject({
      status: 'ok',
      unit: 'count',
      groups: [
        {
          currency: null,
          value: '14',
          breakdown: [
            {
              key: 'claude-sonnet-5-5',
              label: 'Claude Sonnet 5.5',
              value: '14',
            },
          ],
        },
      ],
    })
    expect(byModel).toMatchObject({
      status: 'ok',
      unit: 'count',
      groups: [
        {
          currency: null,
          value: '5',
          breakdown: [
            {
              key: 'claude-sonnet-5-5',
              label: 'Claude Sonnet 5.5',
              value: '5',
            },
          ],
        },
      ],
    })
    expect(mocks.queryPlatformAiOrganizationsByModel).toHaveBeenCalledWith(
      expect.any(Object),
      'model',
      50
    )
    expect(cost).toMatchObject({
      status: 'ok',
      unit: 'money',
      groups: [
        {
          currency: 'USD',
          value: '1850',
          breakdown: [{ key: 'anthropic', label: 'Anthropic', value: '1850' }],
        },
      ],
    })
    expect(JSON.stringify([execs, byModel, cost])).not.toMatch(/ten_|org_/)
  })

  it('lists aggregate counts and grouped money metrics only, never split by organization', () => {
    for (const definition of listPlatformDefinitions()) {
      expect(['count', 'money']).toContain(definition.unit)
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
