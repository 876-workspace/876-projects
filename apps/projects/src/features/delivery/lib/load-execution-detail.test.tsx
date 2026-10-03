import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  execution: vi.fn(),
  run: vi.fn(),
  executions: vi.fn(),
  reports: vi.fn(),
  checks: vi.fn(),
  step: vi.fn(),
  brief: vi.fn(),
  issue: vi.fn(),
  development: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      executions: { retrieve: mocks.execution, list: mocks.executions },
      runs: { retrieve: mocks.run },
      reports: { list: mocks.reports },
      verificationChecks: { list: mocks.checks },
      steps: { retrieve: mocks.step },
      briefs: { retrieve: mocks.brief },
    },
    issues: { retrieve: mocks.issue },
    developmentLinks: { list: mocks.development },
  },
}))
const { loadExecutionDetail } = await import('./load-execution-detail')
const missing = { data: null, error: { code: 'projects/not-found' } }
beforeEach(() => {
  vi.resetAllMocks()
  mocks.execution.mockResolvedValue({
    data: { id: 'execution', runId: 'run', stepId: null, briefId: null },
    error: null,
  })
  mocks.run.mockResolvedValue({ data: { issueId: 'issue' }, error: null })
  for (const key of [
    'executions',
    'reports',
    'checks',
    'issue',
    'development',
  ] as const)
    mocks[key].mockResolvedValue({ data: [], error: null })
})
it('stops related reads when the tenant-scoped execution is unavailable', async () => {
  mocks.execution.mockResolvedValue(missing)
  expect(await loadExecutionDetail('org', 'execution')).toEqual(missing)
  expect(mocks.run).not.toHaveBeenCalled()
  expect(mocks.reports).not.toHaveBeenCalled()
})
it('bounds report summaries and reads only assigned step and brief', async () => {
  await loadExecutionDetail('org', 'execution', 'cursor')
  expect(mocks.execution).toHaveBeenCalledWith('org', 'execution')
  expect(mocks.reports).toHaveBeenCalledWith('org', {
    executionId: 'execution',
    limit: 50,
    startingAfter: 'cursor',
  })
  expect(mocks.step).not.toHaveBeenCalled()
  expect(mocks.brief).not.toHaveBeenCalled()
  expect(mocks.development).toHaveBeenCalledWith('org', 'issue')
})
it('preserves unavailable run context without querying another Issue', async () => {
  mocks.run.mockResolvedValue(missing)
  const result = await loadExecutionDetail('org', 'execution')
  expect(result.data?.run).toEqual(missing)
  expect(result.data?.development).toEqual(missing)
  expect(mocks.issue).not.toHaveBeenCalled()
  expect(mocks.development).not.toHaveBeenCalled()
})
