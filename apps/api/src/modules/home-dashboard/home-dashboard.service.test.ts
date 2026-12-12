import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listIssues: vi.fn(),
  resolveTenant: vi.fn(),
  readClosedFeed: vi.fn(),
  listProjects: vi.fn(),
  listActiveWork: vi.fn(),
  listRecentFinishedWork: vi.fn(),
  listWorkflowStates: vi.fn(),
  listModels: vi.fn(),
  listHarnesses: vi.fn(),
  retrieveUser: vi.fn(),
}))

vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('./home-dashboard.closed-feed.repository.js', () => ({
  CLOSED_WINDOW_SECONDS: 86400,
  readClosedFeed: mocks.readClosedFeed,
}))
vi.mock('../issues/index.js', () => ({ list: mocks.listIssues }))
vi.mock('../projects/index.js', () => ({ list: mocks.listProjects }))
vi.mock('../delivery/index.js', () => ({
  listActiveDeliveryScopes: mocks.listActiveWork,
  listRecentFinishedWork: mocks.listRecentFinishedWork,
}))
vi.mock('../work-structure/index.js', () => ({
  listWorkflowStates: mocks.listWorkflowStates,
}))
vi.mock('../ai-catalog/index.js', () => ({
  listModels: mocks.listModels,
  listHarnesses: mocks.listHarnesses,
}))

import { providers } from '../../providers/index.js'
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
  goal: null,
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
  mocks.resolveTenant.mockResolvedValue({ id: 'tenant_1' })
  mocks.readClosedFeed.mockResolvedValue({
    counts: { total: 0, agents: 0, people: 0 },
    issues: [],
  })
  mocks.listWorkflowStates.mockResolvedValue({
    data: [
      { id: 'wfs_backlog', key: 'backlog', category: 'backlog' },
      { id: 'wfs_started', key: 'in-progress', category: 'started' },
      { id: 'wfs_done', key: 'done', category: 'completed' },
      { id: 'wfs_canceled', key: 'canceled', category: 'canceled' },
    ],
    error: null,
  })
  mocks.listIssues.mockResolvedValue(listResult([openIssue], 12))
  mocks.listProjects.mockResolvedValue(listResult([project], 1))
  mocks.listActiveWork.mockResolvedValue(listResult([scope(work)]))
  mocks.listRecentFinishedWork.mockResolvedValue({ data: [], error: null })
  mocks.listModels.mockResolvedValue({ data: [], error: null })
  mocks.listHarnesses.mockResolvedValue({ data: [], error: null })
  mocks.retrieveUser.mockResolvedValue({ data: null, error: null })
  vi.spyOn(providers.identity, 'createHostPlatformClient').mockReturnValue({
    users: { retrieve: mocks.retrieveUser },
  } as unknown as ReturnType<typeof providers.identity.createHostPlatformClient>)
})

describe('Home dashboard projection', () => {
  it('does not forward an unverified assignee as the completed-feed viewer', async () => {
    const result = await retrieveHomeDashboard(
      'org_1',
      {
        assigneeUserId: 'other_user',
        includeDelivery: false,
        completedScope: 'mine',
      },
      ['issues'],
      {
        scope: {
          unrestricted: true,
          readableIds: new Set<string>(),
          writableIds: new Set<string>(),
          hiddenIds: [],
        },
      }
    )
    expect(result.data?.recentlyCompleted?.scope).toBe('mine')
    expect(mocks.readClosedFeed).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant_1',
        scope: 'mine',
        userId: undefined,
      })
    )
  })

  it('does not read the completed feed without an established access scope', async () => {
    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'other_user', includeDelivery: false },
      ['issues']
    )
    expect(mocks.readClosedFeed).not.toHaveBeenCalled()
    expect(result.data?.recentlyCompleted).toEqual({
      windowSeconds: 86400,
      scope: 'everyone',
      counts: { total: 0, agents: 0, people: 0 },
      rows: [],
    })
  })

  it('filters open issues by workflow state IDs for tenants with many custom states', async () => {
    const customStates = Array.from({ length: 40 }, (_, index) => ({
      id: `wfs_custom_${index}`,
      key: `custom-state-${index}`,
      category: index % 2 === 0 ? 'backlog' : 'started',
    }))
    const states = [
      ...customStates,
      { id: 'wfs_done', key: 'done', category: 'completed' },
      { id: 'wfs_canceled', key: 'canceled', category: 'canceled' },
    ]
    mocks.listWorkflowStates.mockResolvedValue({ data: states, error: null })

    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1', includeDelivery: false },
      ['issues', 'projects']
    )

    expect(result.error).toBeNull()
    expect(mocks.listIssues).toHaveBeenCalledTimes(2)
    expect(mocks.listIssues).toHaveBeenNthCalledWith(1, 'org_1', {
      status_ids: customStates.map((state) => state.id).join(','),
      limit: 100,
      order: 'updated',
    }, undefined, {})
    expect(mocks.listIssues).toHaveBeenNthCalledWith(2, 'org_1', {
      status_ids: customStates.map((state) => state.id).join(','),
      assignee: 'user_1',
      limit: 100,
      order: 'priority',
    }, undefined, {})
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

  it('caps member projects at five most recently updated when member of seven of eight open projects', async () => {
    const allOpen = Array.from({ length: 8 }, (_, index) => ({
      id: `prj_${index + 1}`,
      key: `PRJ${index + 1}`,
      name: `Project ${index + 1}`,
      status: 'active' as const,
      targetDate: null,
      updatedAt: (index + 1) * 100,
      members: index === 7 ? ['user_other'] : ['user_1'],
    }))
    mocks.listProjects.mockImplementation(async (_orgId, query) => {
      const items = allOpen.filter(
        (item) => !query.memberUserId || item.members.includes(query.memberUserId)
      )
      return listResult(items, items.length)
    })

    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1', includeDelivery: false },
      ['issues', 'projects']
    )

    expect(result.error).toBeNull()
    expect(mocks.listProjects).toHaveBeenCalledWith(
      'org_1',
      { limit: 100, memberUserId: 'user_1' },
      undefined
    )
    expect(result.data?.projects).toHaveLength(5)
    expect(result.data?.projects.map((item) => item.id)).toEqual([
      'prj_7',
      'prj_6',
      'prj_5',
      'prj_4',
      'prj_3',
    ])
  })

  it('returns only the three open projects when member of three open and two completed projects', async () => {
    mocks.listProjects.mockResolvedValue(
      listResult([
        { ...project, id: 'prj_1', key: 'P1', status: 'active', updatedAt: 100 },
        { ...project, id: 'prj_2', key: 'P2', status: 'planned', updatedAt: 300 },
        { ...project, id: 'prj_3', key: 'P3', status: 'paused', updatedAt: 200 },
        { ...project, id: 'prj_4', key: 'P4', status: 'completed', updatedAt: 500 },
        { ...project, id: 'prj_5', key: 'P5', status: 'completed', updatedAt: 400 },
        { ...project, id: 'prj_6', key: 'P6', status: 'canceled', updatedAt: 600 },
      ])
    )

    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1', includeDelivery: false },
      ['issues', 'projects']
    )

    expect(result.error).toBeNull()
    expect(result.data?.projects.map((item) => item.id)).toEqual([
      'prj_2',
      'prj_3',
      'prj_1',
    ])
  })

  it('returns an empty list when the user has no project memberships', async () => {
    mocks.listProjects.mockResolvedValue(listResult([], 0))

    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1', includeDelivery: false },
      ['issues', 'projects']
    )

    expect(result.error).toBeNull()
    expect(mocks.listProjects).toHaveBeenCalledWith(
      'org_1',
      { limit: 100, memberUserId: 'user_1' },
      undefined
    )
    expect(result.data?.projects).toEqual([])
  })

  it('excludes a non-member project even when it is busy and uses the signed-in actor id', async () => {
    const busyNonMember = {
      ...project,
      id: 'prj_busy',
      key: 'BUSY',
      name: 'Busy Other Project',
      updatedAt: 9999,
      members: ['user_other'],
    }
    const memberProject = {
      ...project,
      id: 'prj_mine',
      key: 'MINE',
      name: 'My Project',
      updatedAt: 100,
      members: ['user_signed_in'],
    }
    mocks.listProjects.mockImplementation(async (_orgId, query) => {
      const items = [busyNonMember, memberProject].filter(
        (item) => !query.memberUserId || item.members.includes(query.memberUserId)
      )
      return listResult(items, items.length)
    })

    const actor = {
      kind: 'person' as const,
      userId: 'user_signed_in',
      membershipId: 'mem_signed_in',
      executionId: null,
      delegatedProjectId: null,
    }
    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1', includeDelivery: true },
      ['issues', 'projects'],
      { actor }
    )

    expect(result.error).toBeNull()
    expect(mocks.listProjects).toHaveBeenCalledWith(
      'org_1',
      { limit: 100, memberUserId: 'user_signed_in' },
      actor
    )
    expect(result.data?.projects.map((item) => item.id)).toEqual(['prj_mine'])
  })

  it('loads organization-wide completed recent work without readableProjectIds and resolves catalog and person', async () => {
    mocks.listRecentFinishedWork.mockResolvedValue({
      data: [
        {
          id: 'agex_other_project',
          briefId: 'impbrf_1',
          status: 'completed',
          terminationReason: null,
          sessionTitle: null,
          harnessKey: 'codex-cli',
          modelKey: 'gpt-6-sol',
          canonicalModelKey: 'gpt-6-sol',
          rawModelIdentifier: null,
          startedAt: 100n,
          finishedAt: 500n,
          updatedAt: 500n,
          brief: { title: 'Ship org-wide card' },
          assignedIssue: null,
          run: {
            createdByUserId: 'user_2',
            issue: {
              identifier: 'SEC-9',
              summary: 'Shows organization-wide completed runs on Home.',
              assigneeUserId: null,
            },
            project: { key: 'SEC' },
          },
          reports: [
            {
              id: 'rpt_9',
              kind: 'implementation',
              status: 'final',
              result: 'completed',
              title: 'Shipped',
              summary: 'Updated Home card.',
              submittedAt: 495n,
            },
          ],
          changedPaths: ['src/features/home/home-dashboard.tsx'],
        },
      ],
      error: null,
    })
    mocks.listHarnesses.mockResolvedValue({
      data: [{ key: 'codex-cli', name: 'Codex' }],
      error: null,
    })
    mocks.listModels.mockResolvedValue({
      data: [{ key: 'gpt-6-sol', name: 'GPT-6 Sol', aliases: [] }],
      error: null,
    })
    mocks.retrieveUser.mockResolvedValue({
      data: {
        id: 'user_2',
        email: 'ada@example.test',
        first_name: 'Ada',
        last_name: 'Lovelace',
        avatar: 'https://cdn.example/ada.png',
      },
      error: null,
    })

    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1', includeDelivery: true },
      ['delivery'],
      {
        scope: {
          unrestricted: false,
          readableIds: new Set(['prj_1']),
        } as never,
      }
    )

    expect(result.error).toBeNull()
    expect(mocks.listRecentFinishedWork).toHaveBeenCalledWith('org_1', {
      limit: 40,
    })
    expect(result.data?.recentWork).toEqual({
      items: [
        {
          executionId: 'agex_other_project',
          reportId: 'rpt_9',
          issueIdentifier: 'SEC-9',
          issueSummary: 'Shows organization-wide completed runs on Home.',
          projectKey: 'SEC',
          title: 'Ship org-wide card',
          harness: { key: 'codex-cli', name: 'Codex' },
          model: { key: 'gpt-6-sol', name: 'GPT-6 Sol' },
          person: {
            userId: 'user_2',
            name: 'Ada Lovelace',
            avatar: 'https://cdn.example/ada.png',
          },
          ownReport: true,
          changedPaths: ['src/features/home/home-dashboard.tsx'],
          changedPathCount: 1,
          finishedAt: 500,
        },
      ],
    })
  })
})
