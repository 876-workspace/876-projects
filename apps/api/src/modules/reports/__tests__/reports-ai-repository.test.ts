import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('../../../db/index.js', () => ({ prisma: { $queryRaw: mocks.query } }))
const {
  buildAiOverviewQuery,
  retrieveAiOverview,
  buildAiUsageQuery,
  buildAiRetryQuery,
  buildAiOrchestrationQuery,
  buildAiExecutionListQuery,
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
  for (const dimension of [
    'model',
    'model-provider',
    'harness',
    'route',
  ] as const) {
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

it('joins ExecutionUsage and computes decimal-string cost, tokens, unpriced count and costBasis', () => {
  const query = buildAiUsageQuery('tenant', { from: 100, to: 200 }, 'model')
  expect(query.text).toContain('LEFT JOIN projects_execution_usage u')
  expect(query.text).toContain('u.input_tokens')
  expect(query.text).toContain('u.cached_input_tokens')
  expect(query.text).toContain('u.output_tokens')
  expect(query.text).toContain('u.reasoning_tokens')
  expect(query.text).toContain(
    'sum(COALESCE(u.reported_cost, u.calculated_cost))::text'
  )
  expect(query.text).toContain('AS "unpricedExecutions"')
  expect(query.text).toContain('AS "costBasis"')
  expect(query.text).toContain("'api-equivalent'")
  expect(query.text).toContain("'reported'")
  expect(query.text).toContain("'mixed'")
  expect(query.text).toContain("'unknown'")
})

it('filters by family and all recursive descendants using bound parameters', () => {
  const family = "claude'; DROP TABLE projects_ai_model_families;--"
  const query = buildAiUsageQuery(
    'tenant',
    { from: 100, to: 200, family },
    'model'
  )
  expect(query.text).toContain('WITH RECURSIVE family_descendants AS')
  expect(query.text).toContain('FROM projects_ai_model_families f')
  expect(query.text).toContain('JOIN family_descendants fd ON f.parent_key = fd.key')
  expect(query.text).toContain('e.model_family IN (SELECT key FROM family_descendants)')
  expect(query.text).not.toContain(family)
  expect(query.values).toContain(family)
})

it('filters execution lists by family and its descendants', () => {
  const query = buildAiExecutionListQuery('tenant', {
    from: 100,
    to: 200,
    family: 'claude',
  })
  expect(query.text).toContain('e.model_family IN (SELECT key FROM family_descendants)')
})

it.each([
  { family: 'claude', effort: undefined },
  { family: undefined, effort: 'high' },
  { family: 'claude', effort: 'high' },
  { family: 'unknown', effort: 'unknown' },
])('binds execution list family and effort filters: $family / $effort', (filters) => {
  const query = buildAiExecutionListQuery('tenant', {
    from: 100,
    to: 200,
    ...filters,
  })
  if (filters.family && filters.family !== 'unknown') {
    expect(query.text).toContain('WITH RECURSIVE family_descendants AS')
    expect(query.values).toContain(filters.family)
  } else {
    expect(query.text).not.toContain('WITH RECURSIVE')
  }
  expect(query.text).toContain(
    'LEFT JOIN projects_execution_launch_provenance lp ON lp.execution_id = e.id AND lp.tenant_id ='
  )
  if (filters.effort) {
    expect(query.text).toContain('COALESCE(e.reasoning_canonical, lp.requested_effort)')
    if (filters.effort !== 'unknown') expect(query.values).toContain(filters.effort)
  }
  expect(query.sql).not.toContain('undefined')
  expect(query.values).not.toContain(undefined)
})

it('combines model-family-root CTE with family descendant filter and developer/model/effort filters', () => {
  const query = buildAiUsageQuery(
    'tenant',
    {
      from: 100,
      to: 200,
      developer: 'anthropic',
      family: 'claude',
      model: 'claude-sonnet-5-5',
      effort: 'high',
    },
    'model-family-root'
  )
  expect(query.text).toContain('WITH RECURSIVE family_roots AS')
  expect(query.text).toContain('family_top AS')
  expect(query.text).toContain('family_descendants AS')
  expect(query.text).toContain('e.model_developer_org_key =')
  expect(query.text).toContain('e.model_family IN (SELECT key FROM family_descendants)')
  expect(query.text).toContain('e.canonical_model_key =')
  expect(query.text).toContain('COALESCE(e.reasoning_canonical, lp.requested_effort) =')
  expect(query.values).toContain('anthropic')
  expect(query.values).toContain('claude')
  expect(query.values).toContain('claude-sonnet-5-5')
  expect(query.values).toContain('high')
})
