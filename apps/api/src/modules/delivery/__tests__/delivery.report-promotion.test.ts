import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ tenant: vi.fn(), run: vi.fn(), report: vi.fn(), execution: vi.fn(), draft: vi.fn() }))
vi.mock('../delivery.service.js', () => ({ resolveEnabledTenant: mocks.tenant, resolveRun: mocks.run }))
vi.mock('../delivery.report-service.js', () => ({ retrieveExecutionReport: mocks.report }))
vi.mock('../delivery.repository.js', () => ({ retrieveExecution: mocks.execution }))
vi.mock('../../docs/index.js', () => ({ writeReportDraft: mocks.draft }))
const { promoteExecutionReport } = await import('../delivery.report-promotion-service.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenant.mockResolvedValue({ data: { id: 'tenant' }, error: null })
  mocks.report.mockResolvedValue({ data: { id: 'report', status: 'final', kind: 'research', executionId: 'execution', title: 'Findings', summary: 'Summary', bodyMarkdown: 'Findings body', artifactMetadata: { sources: [] } }, error: null })
  mocks.execution.mockResolvedValue({ id: 'execution', runId: 'run' })
  mocks.run.mockResolvedValue({ data: { id: 'run', projectId: 'project' }, error: null })
  mocks.draft.mockResolvedValue({ data: { pageId: 'page' }, error: null })
})

describe('Execution Report promotion', () => {
  it('resolves tenant-scoped report, execution and run before writing the Docs draft', async () => {
    expect(await promoteExecutionReport('org', 'report')).toEqual({ data: { pageId: 'page' }, error: null })
    expect(mocks.report).toHaveBeenCalledWith('org', 'report')
    expect(mocks.execution).toHaveBeenCalledWith('tenant', 'execution')
    expect(mocks.run).toHaveBeenCalledWith('tenant', 'run')
    expect(mocks.draft).toHaveBeenCalledWith('org', { tenantId: 'tenant', projectId: 'project', runId: 'run', executionId: 'execution', reportId: 'report', title: 'Findings', summary: 'Summary', bodyMarkdown: 'Findings body', artifactMetadata: { sources: [] } })
  })
  it.each([['research', 'partial'], ['implementation', 'final'], ['design', 'superseded']])('rejects %s %s reports', async (kind, status) => {
    mocks.report.mockResolvedValue({ data: { kind, status }, error: null })
    expect((await promoteExecutionReport('org', 'report')).error?.code).toBe('projects/invalid-request')
    expect(mocks.draft).not.toHaveBeenCalled()
  })
  it('does not write when the owning Run cannot be accessed', async () => {
    mocks.run.mockResolvedValue({ data: null, error: { code: 'projects/run-not-found' } })
    expect((await promoteExecutionReport('org', 'report')).error?.code).toBe('projects/run-not-found')
    expect(mocks.draft).not.toHaveBeenCalled()
  })
})
