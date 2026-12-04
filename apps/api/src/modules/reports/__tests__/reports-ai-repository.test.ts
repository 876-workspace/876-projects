import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('../../../db/index.js', () => ({ prisma: { $queryRaw: mocks.query } }))
const {
  buildAiOverviewQuery,
  retrieveAiOverview,
  buildAiUsageQuery,
  buildAiRetryQuery,
  buildAiOrchestrationQuery,
} = await import('../reports.ai-repository.js')
beforeEach(() => vi.resetAllMocks())

it('keeps untrusted tenant/project values as bound parameters', () => {
  const projectId = "project'; DROP TABLE projects_issues;--"
  const query = buildAiOverviewQuery('tenant', {
    from: 100,
    to: 200,
    projectId,
  })
  expect(query.text).not.toContain(projectId)
  expect(query.values).toContain(projectId)
  expect(query.values).toContain('tenant')
  expect(query.values).toContain(100n)
  expect(query.values).toContain(200n)
})
it('propagates repository failures rather than reporting zero activity', async () => {
  const failure = new Error('database unavailable')
  mocks.query.mockRejectedValue(failure)
  await expect(
    retrieveAiOverview('tenant', { from: 100, to: 200 })
  ).rejects.toBe(failure)
})
it('rejects an impossible absent aggregate result', async () => {
  mocks.query.mockResolvedValue([])
  await expect(
    retrieveAiOverview('tenant', { from: 100, to: 200 })
  ).rejects.toThrow('returned no row')
})

it('uses fixed usage columns with bound project and orchestrator restriction', () => {
  for (const dimension of ['model', 'provider', 'harness', 'route'] as const) {
    const query = buildAiUsageQuery(
      'tenant',
      { from: 100, to: 200, projectId: 'project' },
      dimension,
      true
    )
    expect(query.values).toContain('project')
    expect(query.text).toContain("e.role = 'orchestrator'")
    expect(query.text).not.toContain('project_id = project')
  }
})

it('keeps retry period outside the historical ordinal window', () => {
  const query = buildAiRetryQuery('tenant', { from: 100, to: 200 })
  expect(query.text.indexOf('row_number()')).toBeLessThan(
    query.text.lastIndexOf('WHERE a.created_at')
  )
  expect(query.text).toContain('HAVING count(*) > 1')
  expect(query.text).toContain('PARTITION BY e.brief_id')
  expect(query.values).toContain('tenant')
})

it('scopes orchestration children to tenant and run', () => {
  const query = buildAiOrchestrationQuery('tenant', { from: 100, to: 200 })
  expect(query.text).toContain('child.run_id = e.run_id')
  expect(query.text).toContain('child.parent_execution_id = e.id')
  expect(query.values).toContain('tenant')
})

it('limits a user filter to the Runs that user created', () => {
  const query = buildAiOverviewQuery(
    'tenant',
    { from: 100, to: 200, userId: 'usr_1' },
    ['prj_1']
  )
  expect(query.text).toContain('r.created_by_user_id')
  expect(query.values).toContain('usr_1')
})
