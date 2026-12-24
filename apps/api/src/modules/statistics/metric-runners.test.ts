import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  countIssues: vi.fn(),
  countExecutions: vi.fn(),
  countProjects: vi.fn(),
  countOpenGoals: vi.fn(),
  getProjectProgress: vi.fn(),
  calculateExecutionFlow: vi.fn(),
  countActiveAgentSessions: vi.fn(),
}))

vi.mock('../agent-sessions/agent-session.service.js', () => ({
  countActiveAgentSessions: mocks.countActiveAgentSessions,
}))

vi.mock('./statistics.repository.js', () => ({
  countIssues: mocks.countIssues,
  countExecutions: mocks.countExecutions,
  countProjects: mocks.countProjects,
  countOpenGoals: mocks.countOpenGoals,
}))
vi.mock('./execution-flow.repository.js', () => ({
  calculateExecutionFlow: mocks.calculateExecutionFlow,
}))
vi.mock('./ai-metric-runners.js', () => ({
  aiMetricRunners: {
    'ai-executions': vi.fn(),
    'ai-api-equivalent-cost': vi.fn(),
  },
}))
vi.mock('./fleet-metric-runners.js', () => ({
  fleetMetricRunners: {
    'workers-confirmed-running': vi.fn(),
    'executions-queued': vi.fn(),
    'worker-slots-free': vi.fn(),
    'quota-remaining': vi.fn(),
  },
}))
vi.mock('../projects/index.js', () => ({
  getProjectProgress: mocks.getProjectProgress,
}))
import { metricRunners } from './metric-runners.js'
import { MetricUnavailableError, type CalcInput } from './statistics.types.js'

const input = (
  scope: CalcInput['scope'] = { type: 'organization' }
): CalcInput => ({
  tenantId: 'ten_1',
  scope,
  access: null,
  now: 1_700_000_000,
  window: null,
  spine: null,
  breakdown: null,
  limit: 10,
  filters: {},
})
const result = { value: 4, series: null, breakdown: null }

beforeEach(() => {
  vi.clearAllMocks()
  for (const mock of Object.values(mocks)) mock.mockResolvedValue(result)
  mocks.countActiveAgentSessions.mockResolvedValue(4)
})

describe('metric runners', () => {

  it('counts live agent sessions in the requested scope', async () => {
    expect(
      await metricRunners['executions-running']!(
        input({ type: 'project', id: 'p' })
      )
    ).toEqual(result)
    expect(mocks.countActiveAgentSessions).toHaveBeenCalledWith({
      tenantId: 'ten_1',
      projectIds: ['p'],
      createdByUserId: undefined,
      now: 1_700_000_000,
    })
  })
})

describe('project progress metrics', () => {
  const project = { type: 'project', id: 'prj_1' } as const
  const progress = (
    total: number,
    completed: number,
    ratio: number | null
  ) => ({
    work: { total, completed, countRatio: ratio },
  })

  it('project-scope reports the non-canceled total', async () => {
    mocks.getProjectProgress.mockResolvedValue(progress(40, 10, 0.25))
    expect(await metricRunners['project-scope']!(input(project))).toEqual({
      value: 40,
      series: null,
      breakdown: null,
    })
    expect(mocks.getProjectProgress).toHaveBeenCalledWith('ten_1', 'prj_1')
  })

  it('project-completion reports basis points', async () => {
    mocks.getProjectProgress.mockResolvedValue(progress(3, 1, 1 / 3))
    expect(
      (await metricRunners['project-completion']!(input(project))).value
    ).toBe(3333)
    mocks.getProjectProgress.mockResolvedValue(progress(7, 2, 2 / 7))
    expect(
      (await metricRunners['project-completion']!(input(project))).value
    ).toBe(2857)
  })

  it('project-completion is unavailable when there is nothing to measure', async () => {
    mocks.getProjectProgress.mockResolvedValue(progress(0, 0, null))
    await expect(
      metricRunners['project-completion']!(input(project))
    ).rejects.toMatchObject({
      name: 'MetricUnavailableError',
      code: 'metrics/nothing-to-measure',
    })
  })

  it('reports a project that is not in the organization', async () => {
    mocks.getProjectProgress.mockResolvedValue(null)
    await expect(
      metricRunners['project-scope']!(input(project))
    ).rejects.toBeInstanceOf(MetricUnavailableError)
  })
})
