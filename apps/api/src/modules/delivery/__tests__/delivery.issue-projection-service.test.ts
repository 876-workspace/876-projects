import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  runs: vi.fn(),
  links: vi.fn(),
  tasks: vi.fn(),
  criteria: vi.fn(),
  checks: vi.fn(),
  executions: vi.fn(),
  reports: vi.fn(),
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'tenant_1' }),
}))
vi.mock('../../issues/index.js', () => ({
  retrieve: async () => ({
    data: {
      id: 'issue_1',
      identifier: 'PROJ-1',
      status: 'todo',
    },
    error: null,
  }),
}))
vi.mock('../delivery.service.js', () => ({
  requireDeliveryEnabled: async () => null,
}))
vi.mock('../../development-links/index.js', () => ({ list: mocks.links }))
vi.mock('../../run-tasks/index.js', () => ({ listIssueTasks: mocks.tasks }))
vi.mock('../delivery.repository.js', () => ({
  listRunsByIssue: mocks.runs,
  listCriteriaByIssue: mocks.criteria,
  listChecksByRun: mocks.checks,
  listExecutionsByRun: mocks.executions,
  listCompletionReportsByRun: mocks.reports,
}))
import { getIssueDeliveryProjection } from '../delivery.issue-projection-service.js'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.runs.mockResolvedValue([
    { id: 'run_1', status: 'completed', result: 'completed', targets: [] },
  ])
  mocks.links.mockResolvedValue({ data: [], error: null })
  mocks.tasks.mockResolvedValue({
    data: [
      { status: 'pending', taskClass: 'system' },
      { status: 'completed', taskClass: 'work' },
      { status: 'completed', taskClass: 'correction' },
    ],
    error: null,
  })
  mocks.criteria.mockResolvedValue([])
  mocks.checks.mockResolvedValue([])
  mocks.executions.mockResolvedValue([])
  mocks.reports.mockResolvedValue([])
})

describe('issue projection evidence collection', () => {
  it('preserves Run results and semantic task classes in the derived projection', async () => {
    const result = await getIssueDeliveryProjection('org_1', 'PROJ-1')
    expect(result.error).toBeNull()
    expect(result.data?.deliveryState).toBe('completed-evidence')
    expect(result.data?.evidence.semanticTasksPending).toBe(0)
    expect(result.data?.evidence.semanticTasksCompleted).toBe(2)
    expect(result.data?.attributionStatus).toBe('unavailable')
    expect(mocks.runs).toHaveBeenCalledWith('tenant_1', 'issue_1')
  })

  it('does not turn a partial terminal Run into a done recommendation', async () => {
    mocks.runs.mockResolvedValue([
      { id: 'run_1', status: 'completed', result: 'partial', targets: [] },
    ])
    const result = await getIssueDeliveryProjection('org_1', 'PROJ-1')
    expect(result.data?.deliveryState).not.toBe('completed-evidence')
    expect(result.data?.recommendedTransition).toBeUndefined()
  })

  it('preserves evidence lookup failures rather than returning empty evidence', async () => {
    const error = { code: 'projects/tenant-not-found', message: 'Unavailable' }
    mocks.tasks.mockResolvedValue({ data: null, error })
    expect(await getIssueDeliveryProjection('org_1', 'PROJ-1')).toEqual({
      data: null,
      error,
    })
  })
})
