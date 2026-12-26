import {
  projectsReportRegistry,
  type ReportRunQuery,
} from '@876/projects/reports'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  prisma: {
    $queryRaw: vi.fn(),
    project: { findMany: vi.fn() },
    goal: { findMany: vi.fn(), count: vi.fn() },
    issue: { groupBy: vi.fn() },
    workflowState: { findMany: vi.fn() },
    run: { groupBy: vi.fn() },
    reconciliationObligation: { groupBy: vi.fn() },
  },
  repository: {
    listReportTimeEntries: vi.fn(),
    listReportBudgets: vi.fn(),
    listReportRates: vi.fn(),
    listReportBillings: vi.fn(),
    listReportProjectNames: vi.fn(),
    listReportIssueIdentifiers: vi.fn(),
    listCapacities: vi.fn(),
    retrieveReportProject: vi.fn(),
    retrieveReportReleaseUnit: vi.fn(),
    listDeliveryDeployments: vi.fn(),
    listDeliveryChangeEntriesWithMergeTimes: vi.fn(),
    listDeliveryRegressionBugs: vi.fn(),
  },
  ai: {
    retrieveAiOverview: vi.fn(),
    retrieveAiResults: vi.fn(),
    retrieveAiUsage: vi.fn(),
    retrieveAiOrchestration: vi.fn(),
    retrieveAiRetries: vi.fn(),
    listAiExecutions: vi.fn(),
  },
  tenants: { resolveTenant: vi.fn() },
}))

vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../reports.repository.js', () => mocks.repository)
vi.mock('../reports.ai-repository.js', () => mocks.ai)
vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../docs/docs.progress.js', () => ({
  countActiveUnitsByStatus: vi.fn(async () => []),
  listActiveUnits: vi.fn(),
  unitReadinessFilter: vi.fn(),
}))
vi.mock('../../ai-catalog/index.js', () => ({
  resolveCatalogLabels: vi.fn(async () => new Map([['codex', 'Codex CLI']])),
}))

const { runReport, exportReport, listReportDefinitions } =
  await import('../reports.run.service.js')
const { reportExecutors } = await import('../executors/index.js')
const { issueMetricSql } =
  await import('../../statistics/statistics.repository.js')
const { projectMetricRunners } =
  await import('../../statistics/project-metric-runners.js')

const NOW = 1_788_000_000
const DAY = 86_400
const MODULES = [
  'reports',
  'issues',
  'projects',
  'goals',
  'time-tracking',
  'project-finance',
  'delivery',
]
const OPEN_ACCESS = {
  readable: null,
  permissions: null,
  money: { all: false, userId: 'user_1' },
}
const PERIOD = { key: 'custom' as const, from: NOW - 30 * DAY, to: NOW }
const org = { type: 'organization' as const }

function issue(overrides: Record<string, unknown> = {}) {
  return {
    id: 'iss_1',
    identifier: 'ALPHA-1',
    title: 'First',
    projectId: 'prj_alpha',
    projectName: 'Alpha',
    status: 'todo',
    category: 'unstarted',
    typeKey: 'task',
    priority: 'high',
    assigneeUserId: 'usr_1',
    goalId: 'goal_1',
    estimate: 3,
    dueDate: BigInt(NOW - 3 * DAY),
    createdAt: BigInt(NOW - 10 * DAY),
    startedAt: BigInt(NOW - 6 * DAY),
    completedAt: null,
    ...overrides,
  }
}

const entry = (overrides: Record<string, unknown> = {}) => ({
  id: 'tme_1',
  tenantId: 'ten_1',
  projectId: 'prj_alpha',
  issueId: 'iss_1',
  userId: 'usr_1',
  startedAt: BigInt(NOW - DAY),
  durationMinutes: 120,
  billable: true,
  deletedAt: null,
  ...overrides,
})

const project = (overrides: Record<string, unknown> = {}) => ({
  id: 'prj_alpha',
  name: 'Alpha',
  key: 'ALPHA',
  status: 'active',
  health: 'on-track',
  ...overrides,
})

type Sql = { sql: string; values: unknown[] }
const flat = (sql: Sql) => sql.sql.replace(/\s+/g, ' ')

let issues: ReturnType<typeof issue>[] = []

async function run(query: ReportRunQuery) {
  const result = await runReport('org_1', query, MODULES, OPEN_ACCESS)
  expect(result.error).toBeNull()
  return result.data!
}
const cells = async (query: ReportRunQuery) =>
  (await run(query)).rows.map((row) => row.cells)

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date(NOW * 1000))
  issues = [issue()]
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.prisma.$queryRaw.mockImplementation(async (sql: Sql) => {
    if (!sql?.sql) return []
    const text = flat(sql)
    if (text.includes('min(created_at)')) return [{ at: 1 }]
    if (text.includes('d.successor_issue_id AS "issueId"'))
      return [
        { issueId: 'iss_1', identifier: 'ALPHA-9', readable: true },
        { issueId: 'iss_1', identifier: 'SECRET-1', readable: false },
      ]
    if (text.includes('t.ts AS "changedAt"'))
      return sql.values.includes('project-changed') &&
        text.includes('e.to_value')
        ? [{ ...issue(), changedAt: BigInt(NOW - DAY) }]
        : []
    return issues
  })
  mocks.prisma.project.findMany.mockResolvedValue([project()])
  mocks.prisma.goal.findMany.mockResolvedValue([
    {
      id: 'goal_1',
      key: 'ship',
      name: 'Ship',
      status: 'open',
      ownerUserId: null,
      targetDate: null,
      projectId: 'prj_alpha',
      project: { name: 'Alpha' },
    },
  ])
  mocks.prisma.workflowState.findMany.mockResolvedValue([
    { id: 'done', category: 'completed' },
    { id: 'todo', category: 'unstarted' },
    { id: 'gone', category: 'canceled' },
  ])
  mocks.prisma.issue.groupBy.mockResolvedValue(
    [
      ['done', 1],
      ['todo', 3],
      ['gone', 2],
    ].map(([workflowStateId, count]) => ({
      projectId: 'prj_alpha',
      workflowStateId,
      _count: { _all: count, estimate: 0 },
      _sum: { estimate: 0 },
    }))
  )
  mocks.prisma.run.groupBy.mockResolvedValue([])
  mocks.prisma.reconciliationObligation.groupBy.mockResolvedValue([])
  mocks.repository.listReportTimeEntries.mockResolvedValue([entry()])
  mocks.repository.listReportBudgets.mockResolvedValue([
    {
      id: 'bdg_1',
      projectId: 'prj_alpha',
      scope: 'project',
      amountMinor: 10000,
      hours: null,
      thresholdPercent: 80,
    },
  ])
  mocks.repository.listReportRates.mockResolvedValue([
    {
      id: 'rte_1',
      projectId: 'prj_alpha',
      userId: null,
      scope: 'project',
      billRateMinor: 6000,
      costRateMinor: 3000,
      effectiveFrom: null,
      effectiveTo: null,
    },
  ])
  mocks.repository.listReportBillings.mockResolvedValue([
    { projectId: 'prj_alpha', currency: 'USD' },
  ])
  mocks.repository.listReportProjectNames.mockResolvedValue([
    { id: 'prj_alpha', name: 'Alpha' },
  ])
  mocks.repository.listReportIssueIdentifiers.mockResolvedValue([
    { id: 'iss_1', identifier: 'ALPHA-1' },
  ])
  mocks.repository.listCapacities.mockResolvedValue([])
  mocks.repository.listDeliveryDeployments.mockResolvedValue([])
  mocks.repository.listDeliveryChangeEntriesWithMergeTimes.mockResolvedValue([])
  mocks.repository.listDeliveryRegressionBugs.mockResolvedValue([])
  mocks.ai.retrieveAiOverview.mockResolvedValue({
    runs: 2,
    completedExecutions: 1,
  })
  mocks.ai.retrieveAiResults.mockResolvedValue({
    executions: [
      {
        modelKey: 'gpt',
        harnessKey: 'codex',
        routeKey: null,
        role: 'implementer',
        status: 'completed',
        result: null,
        accepted: true,
        count: 3,
      },
      {
        modelKey: 'gemini',
        harnessKey: 'agy',
        routeKey: null,
        role: 'reviewer',
        status: 'completed',
        result: null,
        accepted: false,
        count: 1,
      },
    ],
    reports: [],
  })
  mocks.ai.retrieveAiUsage.mockResolvedValue([
    {
      key: 'codex',
      label: 'codex',
      requested: false,
      executions: 4,
      orchestrator: 4,
      implementer: 0,
      reviewer: 0,
      researcher: 0,
      verifier: 0,
      completed: 3,
      failed: 1,
      finalReports: 3,
      averageDurationMs: null,
      distinctRuns: 2,
      distinctIssues: 2,
      inputTokens: 120_000,
      cachedInputTokens: 40_000,
      outputTokens: 15_000,
      reasoningTokens: 5_000,
      apiValue: '1.25',
      currency: 'USD',
      unpricedRequests: 1,
      cash: null,
      cashCurrency: null,
      cashState: 'unknown',
      unknownFundingRequests: 3,
      restricted: true,
    },
  ])
  mocks.ai.retrieveAiOrchestration.mockResolvedValue({
    executions: 4,
    runs: 2,
    childExecutions: 6,
    averageChildrenPerOrchestrator: 1.5,
  })
  mocks.ai.retrieveAiRetries.mockResolvedValue([
    {
      issueId: 'iss_1',
      identifier: 'ALPHA-1',
      title: 'First',
      projectId: 'prj_alpha',
      executions: 3,
      retries: 1,
      quotaExhausted: 0,
      failed: 1,
      killed: 0,
    },
  ])
  mocks.ai.listAiExecutions.mockResolvedValue([
    {
      id: 'agex_1',
      createdAt: BigInt(NOW - DAY),
      status: 'completed',
      role: 'implementer',
      modelKey: 'gpt',
      harnessKey: 'codex',
      routeKey: null,
      projectId: 'prj_alpha',
      identifier: 'ALPHA-1',
      runId: 'run_1',
      startedAt: BigInt(NOW - 100),
      finishedAt: BigInt(NOW - 40),
      accepted: false,
      reportResult: null,
    },
  ])
})

describe('report executors', () => {
  it('has an executor for every registered report and no others', () =>
    expect(Object.keys(reportExecutors).sort()).toEqual(
      projectsReportRegistry
        .list()
        .map((definition) => definition.key)
        .sort()
    ))

  it('groups the Issue summary and totals it', async () => {
    issues = [issue(), issue({ id: 'iss_2' }), issue({ priority: 'low' })]
    const result = await run({ key: 'issue-summary', scope: org })
    expect(result.rows.map((row) => row.cells.issues)).toEqual([2, 1])
    expect(result.totals).toEqual([{ currency: null, cells: { issues: 3 } }])
  })

  it('applies the work period to the Issue summary query', async () => {
    await run({ key: 'issue-summary', scope: org, period: PERIOD })
    const sql = mocks.prisma.$queryRaw.mock.calls[0]![0] as Sql
    expect(flat(sql)).toContain('i.created_at >=')
    expect(sql.values).toContain(PERIOD.from)
  })

  it('lists Issue details', async () => {
    expect(await cells({ key: 'issue-details', scope: org })).toMatchObject([
      { identifier: 'ALPHA-1', 'project-name': 'Alpha', estimate: 3 },
    ])
  })

  it('buckets open Issues by age', async () => {
    const rows = await cells({ key: 'issue-aging', scope: org })
    expect(rows.map((row) => row.issues)).toEqual([0, 1, 0, 0, 0])
  })

  it('names only the blockers the caller may read', async () => {
    expect(await cells({ key: 'blocked-issues', scope: org })).toMatchObject([
      { blockers: 'ALPHA-9', 'blocker-count': 2 },
    ])
  })

  it('counts the days an Issue is overdue', async () => {
    expect(await cells({ key: 'overdue-issues', scope: org })).toMatchObject([
      { 'days-overdue': 3 },
    ])
  })

  it('reports completed out of not-canceled Issues as health progress', async () => {
    expect(await cells({ key: 'project-health', scope: org })).toMatchObject([
      { 'progress-percent': 25, overdue: 1, 'open-items': 1 },
    ])
  })

  it('reports Goal progress', async () => {
    issues = [issue(), issue({ id: 'iss_2', category: 'completed' })]
    expect(await cells({ key: 'goal-progress', scope: org })).toMatchObject([
      { 'goal-key': 'ship', issues: 2, completed: 1, 'completion-percent': 50 },
    ])
  })

  it('lists scope changes by direction', async () => {
    expect(
      await cells({
        key: 'scope-changes',
        scope: { type: 'project', id: 'prj_alpha' },
        period: PERIOD,
      })
    ).toMatchObject([{ direction: 'added', 'changed-at': NOW - DAY }])
  })

  it('measures cycle and lead time', async () => {
    issues = [issue({ completedAt: BigInt(NOW - DAY) })]
    expect(await cells({ key: 'issue-cycle-time', scope: org })).toMatchObject([
      { 'cycle-time-seconds': 5 * DAY, 'lead-time-seconds': 9 * DAY },
    ])
  })

  it('sums time by group and lists entries', async () => {
    mocks.repository.listReportTimeEntries.mockResolvedValue([
      entry(),
      entry({ id: 'tme_2', billable: false, durationMinutes: 30 }),
    ])
    expect(await cells({ key: 'time-summary', scope: org })).toEqual([
      {
        project: 'prj_alpha',
        'project-name': 'Alpha',
        'billable-minutes': 120,
        'non-billable-minutes': 30,
        'total-minutes': 150,
      },
    ])
    expect(await cells({ key: 'time-details', scope: org })).toHaveLength(2)
  })

  it('totals budget variance per currency with one billing read', async () => {
    const result = await run({ key: 'budget-variance', scope: org })
    expect(result.rows[0]!.cells).toMatchObject({
      'budget-minor': '10000',
      'actual-cost-minor': '6000',
      'variance-minor': '-4000',
    })
    expect(result.totals).toMatchObject([
      { currency: 'USD', cells: { 'actual-cost-minor': '6000' } },
    ])
    expect(mocks.repository.listReportBillings).toHaveBeenCalledTimes(1)
  })

  it('reports planned minutes as unavailable, never zero', async () => {
    const result = await run({ key: 'workload', scope: org })
    expect(result.rows[0]!.cells).toMatchObject({
      'estimate-points': 3,
      'planned-minutes': null,
      'logged-minutes': 120,
    })
    expect(result.warnings).toMatchObject([{ column: 'planned-minutes' }])
  })

  it('explains delivery figures without enough samples', async () => {
    const result = await run({ key: 'delivery', scope: org })
    expect(result.totals[0]!.cells['lead-time']).toBeNull()
    expect(result.warnings).toHaveLength(4)
  })

  it('summarises executions with overview totals', async () => {
    const result = await run({ key: 'execution-summary', scope: org })
    expect(result.rows.map((row) => row.cells)).toEqual([
      { outcome: 'completed', records: 4 },
    ])
    expect(result.totals[0]!.cells).toMatchObject({
      records: 4,
      runs: 2,
      'completed-executions': 1,
    })
  })

  it('lists executions and retried work', async () => {
    expect(await cells({ key: 'execution-details', scope: org })).toMatchObject(
      [{ 'duration-seconds': 60 }]
    )
    expect(await cells({ key: 'execution-retries', scope: org })).toMatchObject(
      [{ identifier: 'ALPHA-1', retries: 1 }]
    )
  })

  it.each([
    'developer-usage',
    'family-root-usage',
    'family-usage',
    'model-usage',
    'effort-usage',
    'model-effort-usage',
    'harness-usage',
    'provider-usage',
    'route-usage',
  ])('labels %s rows and includes tokens, value and payment', async (key) => {
    expect(await cells({ key, scope: org })).toMatchObject([
      {
        key: 'codex',
        label: 'Codex CLI',
        executions: 4,
        'input-tokens': 120_000,
        'cached-input-tokens': 40_000,
        'output-tokens': 15_000,
        'reasoning-tokens': 5_000,
        'api-value': '1.25',
        currency: 'USD',
        'unpriced-requests': 1,
        cash: null,
        'cash-state': 'unknown',
        restricted: true,
      },
    ])
  })

  it('passes developer, family, model and effort tree filters to retrieveAiUsage', async () => {
    await run({
      key: 'effort-usage',
      scope: org,
      period: PERIOD,
      filters: {
        and: [
          { field: 'developer', op: 'eq', value: 'anthropic' },
          { field: 'family', op: 'eq', value: 'claude' },
          { field: 'model', op: 'eq', value: 'claude-sonnet-5-5' },
        ],
      },
    })
    expect(mocks.ai.retrieveAiUsage).toHaveBeenCalledWith(
      'ten_1',
      expect.objectContaining({
        developer: 'anthropic',
        family: 'claude',
        model: 'claude-sonnet-5-5',
      }),
      'reasoning',
      false,
      undefined,
      OPEN_ACCESS.money
    )
  })

  it('does not count an orchestration execution twice', async () => {
    const result = await run({ key: 'orchestration', scope: org })
    expect(result.rows).toHaveLength(2)
    expect(result.totals[0]!.cells).toMatchObject({
      executions: 4,
      'child-executions': 6,
    })
  })
})

describe('reconciliation', () => {
  const where = (sql: Sql) =>
    flat(sql).slice(flat(sql).indexOf('FROM projects_issues i'))

  it('lists exactly the rows issues-completed counts', async () => {
    issues = [issue(), issue({ id: 'iss_2' })]
    const result = await run({
      key: 'issue-details',
      scope: org,
      period: PERIOD,
      filters: { field: 'status-category', op: 'eq', value: 'completed' },
    })
    const listed = mocks.prisma.$queryRaw.mock.calls[0]![0] as Sql
    const counted = issueMetricSql(
      {
        tenantId: 'ten_1',
        scope: org,
        access: null,
        now: NOW,
        window: { from: PERIOD.from, to: PERIOD.to },
        spine: null,
        breakdown: null,
        limit: 10,
        filters: {},
      },
      'completed'
    ).total as unknown as Sql
    expect(where(listed).replace(' ORDER BY i.id', '')).toBe(where(counted))
    expect(listed.values.slice(-counted.values.length)).toEqual(counted.values)
    // The fixture answers every Issue query; the filter keeps completed ones.
    expect(result.totalCount).toBe(0)
    issues = [issue({ category: 'completed' })]
    expect(
      (
        await run({
          key: 'issue-details',
          scope: org,
          period: PERIOD,
          filters: { field: 'status-category', op: 'eq', value: 'completed' },
        })
      ).totalCount
    ).toBe(1)
  })

  it('totals project progress to project-scope and project-completion', async () => {
    const scope = { type: 'project' as const, id: 'prj_alpha' }
    mocks.prisma.project.findMany.mockResolvedValue([project()])
    const result = await run({ key: 'project-progress', scope })
    const input = {
      tenantId: 'ten_1',
      scope,
      access: null,
      now: NOW,
      window: null,
      spine: null,
      breakdown: null,
      limit: 10,
      filters: {},
    }
    const total = await projectMetricRunners['project-scope']!(input)
    const completion = await projectMetricRunners['project-completion']!(input)
    expect(result.totals[0]!.cells.scope).toBe(total.value)
    expect(result.totals[0]!.cells['completion-percent']).toBe(
      Number(completion.value) / 100
    )
  })
})

describe('running a report', () => {
  it('pages rows with a cursor', async () => {
    issues = [issue(), issue({ id: 'iss_2' }), issue({ id: 'iss_3' })]
    const first = await run({ key: 'issue-details', scope: org, limit: 2 })
    expect(first.hasMore).toBe(true)
    const second = await run({
      key: 'issue-details',
      scope: org,
      limit: 2,
      cursor: first.nextCursor!,
    })
    expect(second.rows).toHaveLength(1)
    expect(second.nextCursor).toBeNull()
  })

  it('exports every row as CSV', async () => {
    issues = [issue(), issue({ id: 'iss_2', identifier: 'ALPHA-2' })]
    const result = await exportReport(
      'org_1',
      {
        key: 'issue-details',
        scope: org,
        columns: ['identifier', 'title'],
      },
      MODULES,
      OPEN_ACCESS
    )
    expect(result.data).toEqual({
      filename: 'issue-details.csv',
      csv: 'Issue,Title\r\nALPHA-1,First\r\nALPHA-2,First\r\n',
    })
  })

  it.each([
    ['a module that is off', ['reports'], OPEN_ACCESS],
    ['a missing permission', MODULES, { readable: null, permissions: [] }],
    [
      'a Project outside the read scope',
      MODULES,
      {
        readable: { projectIds: [], allowShared: false, teamIds: undefined },
        permissions: null,
      },
    ],
  ])('refuses %s', async (_name, modules, access) => {
    const result = await runReport(
      'org_1',
      { key: 'issue-details', scope: { type: 'project', id: 'prj_alpha' } },
      modules,
      access
    )
    expect(result.error?.code).toBe('projects/forbidden')
    expect(mocks.prisma.$queryRaw).not.toHaveBeenCalled()
  })

  it('refuses an unknown filter', async () => {
    const result = await runReport(
      'org_1',
      {
        key: 'issue-details',
        scope: org,
        filters: { field: 'secret', op: 'eq', value: 1 },
      },
      MODULES,
      OPEN_ACCESS
    )
    expect(result.error?.code).toBe('projects/invalid-request')
  })

  it('lets a calculation failure fail the report', async () => {
    mocks.prisma.$queryRaw.mockRejectedValue(new Error('database unavailable'))
    await expect(
      runReport(
        'org_1',
        { key: 'issue-details', scope: org },
        MODULES,
        OPEN_ACCESS
      )
    ).rejects.toThrow('database unavailable')
  })

  it('lists only definitions the caller may run', () => {
    expect(
      listReportDefinitions(MODULES, ['issues.view']).every(
        (definition) => definition.permission === 'issues.view'
      )
    ).toBe(true)
    expect(listReportDefinitions([], null)).toEqual([])
  })
})
