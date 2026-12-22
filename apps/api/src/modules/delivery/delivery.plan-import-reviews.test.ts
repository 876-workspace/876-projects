import { beforeEach, describe, expect, it, vi } from 'vitest'
import { importPlanningFolder } from './delivery.plan-import.js'

const mocks = vi.hoisted(() => ({
  importExecutionReview: vi.fn(),
  retrieveTask: vi.fn(),
  listExecutionsByRun: vi.fn(),
  compareImportedReview: vi.fn(),
  retrieveRun: vi.fn(),
  retrieveRunExecution: vi.fn(),
}))

vi.mock('../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'ten_1' }),
}))
vi.mock('../issues/issues.service.js', () => ({
  create: async () => ({ data: { id: 'iss_1' }, error: null }),
  retrieve: vi.fn(),
  update: vi.fn(),
}))
vi.mock('../work-structure/index.js', () => ({
  listGoals: async () => ({ data: [], error: null }),
  createGoal: vi.fn(),
}))
vi.mock('../plans/index.js', () => ({
  findPlanBySourceRef: async () => null,
}))
vi.mock('../plans/plans.service.js', () => ({
  create: async () => ({ data: { id: 'plan_1' }, error: null }),
  retrieve: vi.fn(),
  update: vi.fn(),
  linksUpdate: async () => ({ data: { id: 'plan_1' }, error: null }),
  checkPlanningCompleteness: async () => ({ data: [], error: null }),
}))
vi.mock('../plans/plan-phases.service.js', () => ({
  createPhase: vi.fn(),
  listPhases: async () => ({ data: [], error: null }),
}))
vi.mock('./delivery.service.js', () => ({
  createRun: async () => ({ data: { run: { id: 'run_1' } }, error: null }),
  updateRun: async () => ({ data: { id: 'run_1' }, error: null }),
}))
vi.mock('./delivery.plan-service.js', () => ({
  listSteps: async () => ({ data: [], error: null }),
  createStep: async (_o: string, _r: string, body: { key: string }) => ({
    data: { id: `step_${body.key}`, key: body.key },
    error: null,
  }),
  createBrief: async (_o: string, _r: string, body: { key: string }) => ({
    data: { id: `brief_${body.key}`, key: body.key },
    error: null,
  }),
  updateBrief: vi.fn(),
  listBriefs: async () => ({ data: [], error: null }),
  listBriefsForImport: async () => ({ data: [], error: null }),
  createDependency: vi.fn(),
  updateDecision: vi.fn(),
}))
vi.mock('./delivery.phase-service.js', () => ({
  createScopedDecision: vi.fn(),
}))
vi.mock('./delivery.execution-service.js', () => ({
  createExecution: async () => ({ data: { id: 'exec_1' }, error: null }),
  updateExecution: async () => ({ data: { id: 'exec_1' }, error: null }),
  submitExecutionReport: async () => ({ data: { id: 'exec_1' }, error: null }),
}))
vi.mock('./delivery.report-service.js', () => ({
  createExecutionReport: async () => ({ data: { id: 'rep_1' }, error: null }),
}))
vi.mock('../reviews/index.js', () => ({
  importExecutionReview: mocks.importExecutionReview,
  compareImportedReview: mocks.compareImportedReview,
}))
vi.mock('../run-tasks/index.js', () => ({ retrieveTask: mocks.retrieveTask }))
vi.mock('./delivery.repository.js', () => ({
  retrieveProjectInTenant: async () => ({ id: 'prj_1' }),
  retrieveProjectRunBySourceRef: mocks.retrieveRun,
  findRunByPlan: async () => null,
  listRunsByIssue: async () => [],
  findCompletedRunForPlan: async () => null,
  countBriefExecutions: async () => 0,
  listDependenciesByRun: async () => [],
  findPlanDecisionBySourceRef: async () => null,
  retrieveRunExecutionBySourceRef: mocks.retrieveRunExecution,
  listImportedReports: async () => [],
  listExecutionsByRun: mocks.listExecutionsByRun,
}))

const FRONT =
  '---\nbrief: 01a-child\nstatus: complete\nresult: completed\nworker:\n  harness: agy\n  model: m\n  effort: high\nattempt: 1\n---\n# Report\n\n'

function files(reportBody: string, front = FRONT) {
  return [
    {
      path: 'plan.md',
      content: '# Plan\n\n## Summary\n\nReviews are imported.',
    },
    { path: 'briefs/01a-child.md', content: '# Child\n\nDetails.' },
    { path: 'reports/01a-child-report.md', content: front + reportBody },
  ]
}

const run = (reportBody: string, front?: string) =>
  importPlanningFolder('org_1', 'prj_1', {
    folder: 'plan',
    files: files(reportBody, front),
  })

const reviewResult = (action: string) => ({
  data: {
    action,
    review: { id: 'rev_1' },
    findings: [],
    problems: [] as string[],
  },
  error: null,
})

describe('plan import of reviews', () => {
  it('reports an unchanged review as unchanged in a dry run', async () => {
    vi.resetAllMocks()
    mocks.retrieveRun.mockResolvedValue({ id: 'run_1', issueId: 'iss_1' })
    mocks.retrieveRunExecution.mockResolvedValue({
      id: 'exec_1',
      status: 'completed',
    })
    mocks.listExecutionsByRun.mockResolvedValue([])
    mocks.compareImportedReview.mockResolvedValue({
      data: 'unchanged',
      error: null,
    })

    const result = await importPlanningFolder('org_1', 'prj_1', {
      folder: 'plan',
      dryRun: true,
      files: files('## Orchestrator review (attempt 1)\n\nVerdict: accepted\n'),
    })

    expect(result.data?.items.find((i) => i.kind === 'review')).toMatchObject({
      action: 'unchanged',
    })
    expect(mocks.importExecutionReview).not.toHaveBeenCalled()
  })

  beforeEach(() => {
    vi.resetAllMocks()
    mocks.retrieveRun.mockResolvedValue(null)
    mocks.retrieveRunExecution.mockResolvedValue(null)
    mocks.importExecutionReview.mockResolvedValue(reviewResult('created'))
    mocks.listExecutionsByRun.mockResolvedValue([])
  })

  it('reports a changed review as a conflict', async () => {
    mocks.importExecutionReview.mockResolvedValue(reviewResult('conflict'))
    const result = await run(
      '## Orchestrator review (attempt 1)\n\nVerdict: accepted\n'
    )
    expect(result.data?.items.find((i) => i.kind === 'review')).toMatchObject({
      action: 'conflict',
    })
  })

  it('stages the reviews of a report with no worker and writes nothing', async () => {
    const result = await run(
      '## Orchestrator review (attempt 1)\n\nVerdict: accepted\n',
      '---\nbrief: 01a-child\nstatus: complete\n---\n# Report\n\n'
    )
    expect(mocks.importExecutionReview).not.toHaveBeenCalled()
    expect(result.data?.items.find((i) => i.kind === 'review')).toMatchObject({
      action: 'staged',
      id: null,
    })
  })

  const withOptional = (value: string) =>
    [
      '## Orchestrator review (attempt 1)',
      '',
      'Verdict: needs continuation',
      '### Findings',
      'F01 — Title · minor · missing-test · cause: implementation',
      'Evidence: a/b.ts',
      'Required fix: fix it.',
      `Source execution: ${value}`,
      'Revision: abc1234',
      'Expected: the thing',
    ].join('\n')

  it('imports Source execution and Revision onto the finding', async () => {
    mocks.listExecutionsByRun.mockResolvedValue([
      { id: 'exec_9', sourceRef: 'report:prj_1:plan/reports/other.md#1' },
    ])
    await run(withOptional('reports/other.md#1'))
    const finding = mocks.importExecutionReview.mock.calls[0][1].findings[0]
    expect(finding.evidence).toEqual(
      expect.arrayContaining([
        { kind: 'revision', sha: 'abc1234' },
        { kind: 'note', text: 'Source execution: exec_9' },
      ])
    )
    expect(finding.description).toContain('Expected: the thing')
  })

  it('stages a finding with an unknown or ambiguous execution reference', async () => {
    const unknown = await run(withOptional('reports/none.md'))
    expect(mocks.importExecutionReview.mock.calls[0][1].findings).toEqual([])
    expect(unknown.data?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'review', action: 'staged' }),
      ])
    )
    expect(unknown.data?.problems.map((p) => p.message)).toContain(
      'Source execution of F01: No Execution matches "reports/none.md".'
    )

    mocks.listExecutionsByRun.mockResolvedValue([
      { id: 'exec_a', sourceRef: 'report:prj_1:plan/reports/x.md#1' },
      { id: 'exec_b', sourceRef: 'report:prj_1:plan/reports/x.md#2' },
    ])
    const ambiguous = await run(withOptional('reports/x.md'))
    expect(ambiguous.data?.problems.map((p) => p.message)).toContain(
      'Source execution of F01: More than one Execution matches "reports/x.md".'
    )
  })

  it('imports a report without optional lines with only parser fields', async () => {
    await run(
      '## Orchestrator review (attempt 1)\n\nVerdict: accepted\n### Findings\nF01 — T · minor · missing-test · cause: implementation\nRequired fix: x.\n### Corrections\nC01 — addresses F01 · W · planned\n'
    )
    const finding = mocks.importExecutionReview.mock.calls[0][1].findings[0]
    expect(finding).toMatchObject({
      status: 'open',
      description: 'Required fix: x.',
      evidence: [],
      remediationExecutionId: null,
    })
    expect(mocks.retrieveTask).not.toHaveBeenCalled()
  })

  it('passes done corrections as addressed', async () => {
    await run(
      '## Orchestrator review (attempt 1)\n\nVerdict: accepted\n### Findings\nF01 — T · minor · missing-test · cause: implementation\n### Corrections\nC01 — addresses F01 · W · done\n'
    )
    expect(
      mocks.importExecutionReview.mock.calls[0][1].findings[0].status
    ).toBe('addressed')
  })
})
