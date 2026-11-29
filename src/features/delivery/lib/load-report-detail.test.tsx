import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  report: vi.fn(),
  context: vi.fn(),
  project: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: { reports: { retrieve: mocks.report } },
    projects: { retrieve: mocks.project },
  },
}))
vi.mock('./load-execution-detail.js', () => ({
  loadExecutionDetail: mocks.context,
}))
const { loadReportDetail } = await import('./load-report-detail.js')
const error = { data: null, error: { code: 'projects/not-found' } }
beforeEach(() => {
  vi.resetAllMocks()
  mocks.report.mockResolvedValue({
    data: { id: 'report', executionId: 'worker' },
    error: null,
  })
  mocks.context.mockResolvedValue({
    data: { run: { data: { projectId: 'project' }, error: null } },
    error: null,
  })
  mocks.project.mockResolvedValue({ data: { id: 'project' }, error: null })
})
it('does not load unrelated context after primary report failure', async () => {
  mocks.report.mockResolvedValue(error)
  expect(await loadReportDetail('org', 'missing')).toEqual(error)
  expect(mocks.context).not.toHaveBeenCalled()
  expect(mocks.project).not.toHaveBeenCalled()
})
it('uses report-owned execution and run-owned project with tenant context', async () => {
  await loadReportDetail('org', 'report', 'cursor')
  expect(mocks.report).toHaveBeenCalledWith('org', 'report')
  expect(mocks.context).toHaveBeenCalledWith('org', 'worker', 'cursor')
  expect(mocks.project).toHaveBeenCalledWith('org', 'project')
})
it('preserves a readable report when execution context is missing', async () => {
  mocks.context.mockResolvedValue(error)
  const result = await loadReportDetail('org', 'report')
  expect(result.data?.report.id).toBe('report')
  expect(result.data?.context).toEqual(error)
  expect(result.data?.project).toBeNull()
  expect(mocks.project).not.toHaveBeenCalled()
})
