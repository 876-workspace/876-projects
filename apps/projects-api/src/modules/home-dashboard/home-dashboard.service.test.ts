import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listIssues: vi.fn(),
  listProjects: vi.fn(),
  listActiveWork: vi.fn(),
  listExecutionReports: vi.fn(),
  listWorkflowStates: vi.fn(),
}))

vi.mock('../issues/index.js', () => ({ list: mocks.listIssues }))
vi.mock('../projects/index.js', () => ({ list: mocks.listProjects }))
vi.mock('../delivery/index.js', () => ({
  listActiveDeliveryScopes: mocks.listActiveWork,
  listExecutionReports: mocks.listExecutionReports,
}))
vi.mock('../work-structure/index.js', () => ({
  listWorkflowStates: mocks.listWorkflowStates,
}))

import { retrieveHomeDashboard } from './home-dashboard.service.js'

const openIssue = {
  id: 'iss_1',
  identifier: 'PROJ-1',
  title: 'Home dashboard',
  status: 'in-progress',
  priority: 'high',
  dueDate: Math.floor(Date.now() / 1000) + 100,
  startedAt: 100,
  updatedAt: 200,
  assigneeUserId: 'user_1',
  blocked: true,
}

const work = {
  object: 'projects.active-delivery-work',
  issue: {
    id: 'iss_1',
    identifier: 'PROJ-1',
    title: 'Home dashboard',
    status: 'in-progress',
    assigneeUserId: 'user_1',
  },
  project: { id: 'prj_1', key: 'PROJ', name: 'Projects' },
  milestone: null,
  cycle: null,
  run: {
    id: 'imprun_1',
    number: 1,
    title: 'Home dashboard',
    status: 'implementing',
    strategy: 'direct',
    startedAt: 100,
    harnessSessionId: null,
    executionPattern: 'direct',
    baseRevision: null,
    result: null,
    completionSummary: null,
  },
  currentStep: null,
  orchestrator: null,
  activeExecutions: [
    {
      id: 'agex_1',
      role: 'implementer',
      status: 'running',
      modelKey: 'gpt-6-sol',
      rawModelIdentifier: null,
      harnessKey: 'codex-cli',
      routeKey: null,
      startedAt: 100,
      lastActivityAt: 200,
      presence: {
        state: 'live',
        lastActivityAt: 200,
        ageSeconds: 1,
        expiresAt: Math.floor(Date.now() / 1000) + 59,
      },
      reportStatus: null,
      harnessSessionId: null,
    },
  ],
  branch: null,
  latestActivity: { type: null, at: 200 },
  presence: {
    state: 'live',
    lastActivityAt: 200,
    ageSeconds: 1,
    expiresAt: Math.floor(Date.now() / 1000) + 59,
  },
  taskCounts: {
    total: 2,
    pending: 0,
    inProgress: 1,
    blocked: 1,
    completed: 0,
    canceled: 0,
    skipped: 0,
    failed: 0,
  },
  verification: { passed: 2, failed: 1, pending: 0, skipped: 0 },
  harnessSession: null,
  developmentLinks: [],
  blocked: true,
  softwareEntities: [],
}

const project = {
  id: 'prj_1',
  key: 'PROJ',
  name: 'Projects',
  status: 'active',
  targetDate: null,
  updatedAt: 300,
}

function listResult(
  items: unknown[],
  totalCount: number | null = items.length
) {
  return { data: { items, hasMore: false, totalCount }, error: null }
}

function scope(
  item: {
    issue: { id: string; identifier: string; title: string }
    project: typeof work.project
  },
  state = 'live'
) {
  return {
    object: 'active-delivery-scope',
    scope: {
      kind: 'issue',
      id: item.issue.id,
      identifier: item.issue.identifier,
      title: item.issue.title,
    },
    project: item.project,
    deliveryState: 'active',
    lifecycle: {
      state,
      reason: null,
      startedAt: 100,
      lastActivityAt: 200,
      completedAt: null,
      failedAt: null,
      contested: false,
    },
    presence: {
      state: state === 'live' ? 'live' : 'offline',
      liveAgentCount: state === 'live' ? 1 : 0,
      liveRunCount: state === 'live' ? 1 : 0,
      lastActivityAt: 200,
    },
    progress: {
      issueTotal: 1,
      issueCompleted: 0,
      issueActive: 1,
      issueBlocked: 0,
      percent: 0,
    },
    currentWork: [item],
    currentWorkHasMore: false,
    lastCompletedIssue: null,
    nextIssue: null,
    cycle: null,
    latestActivityAt: 200,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listWorkflowStates.mockResolvedValue({
    data: [
      { key: 'backlog', category: 'backlog' },
      { key: 'in-progress', category: 'started' },
      { key: 'done', category: 'completed' },
      { key: 'canceled', category: 'canceled' },
    ],
    error: null,
  })
  mocks.listIssues.mockResolvedValue(listResult([openIssue], 12))
  mocks.listProjects.mockResolvedValue(listResult([project], 1))
  mocks.listActiveWork.mockResolvedValue(listResult([scope(work)]))
  mocks.listExecutionReports.mockResolvedValue(listResult([]))
})

describe('Home dashboard projection', () => {
  it('composes bounded reads and returns only summary-sized Home data', async () => {
    const staleWork = {
      ...work,
      issue: { ...work.issue, id: 'iss_stale', identifier: 'PROJ-2' },
      run: { ...work.run!, id: 'run_stale', number: 2 },
      presence: {
        state: 'stale' as const,
        lastActivityAt: 1,
        ageSeconds: 600,
        expiresAt: null,
      },
      activeExecutions: work.activeExecutions.map((execution) => ({
        ...execution,
        id: 'execution_stale',
        modelProviderKey: null,
        presence: {
          state: 'stale' as const,
          lastActivityAt: 1,
          ageSeconds: 600,
          expiresAt: null,
        },
      })),
    }
    mocks.listActiveWork.mockResolvedValue(
      listResult([scope(work), scope(staleWork, 'needs-attention')])
    )

    const result = await retrieveHomeDashboard(
      'org_1',
      {
        assigneeUserId: 'user_1',
        includeDelivery: true,
      },
      ['issues', 'projects', 'delivery']
    )

    expect(result.error).toBeNull()
    expect(result.data?.object).toBe('projects.home-dashboard')
    expect(result.data?.summary).toMatchObject({
      mine: 12,
      open: 12,
      activeRuns: 1,
      activeExecutions: 1,
      dueSoon: 1,
    })
    expect(result.data?.liveNow).toHaveLength(1)
    expect(result.data?.liveNow[0]?.issue.id).toBe(work.issue.id)
    expect(result.data?.liveScopes).toHaveLength(1)
    expect(result.data?.summary.liveScopes).toBe(1)
    expect(result.data).not.toHaveProperty('attention')
    expect(JSON.stringify(result.data)).not.toContain('bodyMarkdown')
    expect(mocks.listIssues).toHaveBeenCalledTimes(2)
    expect(mocks.listIssues).toHaveBeenCalledWith('org_1', {
      status: 'backlog,in-progress',
      limit: 100,
      order: 'updated',
    })
    expect(mocks.listActiveWork).toHaveBeenCalledWith('org_1', {
      limit: 100,
    })
    expect(mocks.listExecutionReports).toHaveBeenCalledWith('org_1', {
      status: 'final',
      limit: 8,
    })
  })

  it('omits Delivery reads when the caller cannot access the module', async () => {
    const result = await retrieveHomeDashboard(
      'org_1',
      {
        assigneeUserId: 'user_1',
        includeDelivery: false,
      },
      ['issues', 'projects', 'delivery']
    )

    expect(result.error).toBeNull()
    expect(result.data?.liveNow).toEqual([])
    expect(result.data?.recentReports).toEqual([])
    expect(mocks.listActiveWork).not.toHaveBeenCalled()
    expect(mocks.listExecutionReports).not.toHaveBeenCalled()
  })

  it('omits issue and project reads when their modules are disabled', async () => {
    const result = await retrieveHomeDashboard(
      'org_1',
      {
        assigneeUserId: 'user_1',
        includeDelivery: false,
      },
      ['delivery']
    )

    expect(result.error).toBeNull()
    expect(result.data?.myIssues).toEqual([])
    expect(result.data?.projects).toEqual([])
    expect(result.data?.summary).toMatchObject({ mine: 0, open: 0, dueSoon: 0 })
    expect(mocks.listIssues).not.toHaveBeenCalled()
    expect(mocks.listProjects).not.toHaveBeenCalled()
    expect(mocks.listWorkflowStates).not.toHaveBeenCalled()
  })
})
