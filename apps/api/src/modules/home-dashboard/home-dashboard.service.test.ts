import type { CompletedScope } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listIssues: vi.fn(),
  resolveTenant: vi.fn(),
  readClosedFeed: vi.fn(),
  readActiveTeams: vi.fn(),
  readCompletedHighlights: vi.fn(),
  listMyWorkTeamScope: vi.fn(),
  listReadableTeamIds: vi.fn(),
  listProjects: vi.fn(),
  listActiveWork: vi.fn(),
  listWorkflowStates: vi.fn(),
  listModels: vi.fn(),
  retrieveUser: vi.fn(),
}))

vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('./home-dashboard.closed-feed.repository.js', () => ({
  CLOSED_WINDOW_SECONDS: 86400,
  QUIET_WINDOW_SECONDS: 604800,
  readClosedFeed: mocks.readClosedFeed,
  readActiveTeams: mocks.readActiveTeams,
}))
vi.mock('./home-dashboard.completed-highlights.repository.js', () => ({
  readCompletedHighlights: mocks.readCompletedHighlights,
}))
vi.mock('../teams/index.js', () => ({
  listMyWorkTeamScope: mocks.listMyWorkTeamScope,
  listReadableTeamIds: mocks.listReadableTeamIds,
}))
vi.mock('../issues/index.js', () => ({ list: mocks.listIssues }))
vi.mock('../projects/index.js', () => ({ list: mocks.listProjects }))
vi.mock('../delivery/index.js', () => ({
  listActiveDeliveryScopes: mocks.listActiveWork,
}))
vi.mock('../work-structure/index.js', () => ({
  listWorkflowStates: mocks.listWorkflowStates,
}))
vi.mock('../ai-catalog/index.js', () => ({
  listModels: mocks.listModels,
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
  mocks.readActiveTeams.mockResolvedValue([])
  mocks.readCompletedHighlights.mockResolvedValue({ goals: [], releases: [] })
  mocks.listMyWorkTeamScope.mockResolvedValue({ readable: [], member: [] })
  mocks.listReadableTeamIds.mockResolvedValue([])
  mocks.readClosedFeed.mockResolvedValue({
    counts: { issues: 0, agents: 0, people: 0 },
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
  mocks.listModels.mockResolvedValue({ data: [], error: null })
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
      { assigneeUserId: 'other_user' },
      ['issues']
    )
    expect(mocks.readClosedFeed).not.toHaveBeenCalled()
    expect(result.data?.recentlyCompleted).toEqual({
      windowSeconds: 86400,
      scope: 'everyone',
      scopes: [],
      counts: { issues: 0, goals: 0, releases: 0, agents: 0, people: 0 },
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
      { assigneeUserId: 'user_1' },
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
      { assigneeUserId: 'user_1' },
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
      { assigneeUserId: 'user_1' },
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
      { assigneeUserId: 'user_1' },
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
      { assigneeUserId: 'user_1' },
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

  it('builds rows with one lookup per person and no harness', async () => {
    const close = (
      id: string,
      completedAt: number,
      overrides: Record<string, unknown> = {}
    ) => ({
      id,
      identifier: id,
      title: id,
      completedAt,
      project: {
        id: 'prj_1',
        key: 'PROJ',
        name: 'Projects',
        manualIdentity: { projectType: 'service', iconKey: 'server' },
        detectedIdentity: null,
      },
      goal: null,
      team: null,
      personId: null,
      runCreatedByUserId: 'usr_1',
      modelKey: 'model-1',
      canonicalModelKey: null,
      rawModelIdentifier: null,
      harnessKey: 'codex-cli',
      ...overrides,
    })
    mocks.readClosedFeed.mockResolvedValue({
      counts: { issues: 3, agents: 2, people: 1 },
      issues: [
        close('a', 300),
        close('b', 200, { harnessKey: 'claude-code' }),
        close('c', 100, { personId: 'usr_1', runCreatedByUserId: 'usr_gone' }),
      ],
    })
    mocks.listModels.mockResolvedValue({
      data: [{ key: 'model-1', name: 'Model One', aliases: [] }],
      error: null,
    })
    mocks.retrieveUser.mockImplementation(async ({ id }: { id: string }) =>
      id === 'usr_1'
        ? {
            data: { first_name: 'Jo', last_name: 'Henry', avatar: null },
            error: null,
          }
        : { data: null, error: { code: 'user/not-found' } }
    )

    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1' },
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

    expect(mocks.retrieveUser.mock.calls.map(([args]) => args.id)).toEqual([
      'usr_1',
      'usr_gone',
    ])
    const rows = result.data?.recentlyCompleted.rows
    expect(rows).toHaveLength(1)
    expect(rows?.[0]).toMatchObject({
      type: 'rollup',
      key: 'project:prj_1',
      count: 3,
      project: { identity: { icon: { kind: 'icon', key: 'server' } } },
      attribution: {
        people: [{ userId: 'usr_1', name: 'Jo Henry', avatar: null }],
        peopleCount: 1,
        models: [{ key: 'model-1', name: 'Model One' }],
        modelCount: 1,
      },
    })
    expect(JSON.stringify(rows)).not.toContain('usr_gone')
    expect(JSON.stringify(rows)).not.toContain('codex')
  })
})

describe('Completed work views per viewer', () => {
  const names: Record<string, string> = {
    team_a: 'Alpha',
    team_b: 'Beta',
    team_c: 'Gamma',
    team_open: 'Open',
  }

  function viewer(memberTeams: string[], unrestricted = false) {
    mocks.listMyWorkTeamScope.mockResolvedValue({
      member: memberTeams,
      readable: [...memberTeams, 'team_open'],
    })
    mocks.listReadableTeamIds.mockResolvedValue([...memberTeams, 'team_open'])
    return {
      scope: {
        unrestricted,
        readableIds: new Set<string>(['prj_1']),
        writableIds: new Set<string>(),
        hiddenIds: [],
      },
      actor: {
        kind: 'person' as const,
        userId: 'user_1',
        membershipId: 'mem_1',
        executionId: null,
        delegatedProjectId: null,
        memberType: 'member' as const,
        isAdmin: unrestricted,
        teamPrincipal: {
          kind: 'human' as const,
          tenantId: 'tenant_1',
          membershipId: 'mem_1',
          activeMembership: true,
          activeAppAssignment: true,
          memberType: 'member' as const,
          permissions: [],
        },
      },
    }
  }

  async function feed(
    access: ReturnType<typeof viewer>,
    completedScope?: CompletedScope
  ) {
    return retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1', completedScope },
      ['issues'],
      access
    )
  }

  function placed(
    result: Awaited<ReturnType<typeof feed>>,
    placement: 'tab' | 'overflow'
  ) {
    return result.data?.recentlyCompleted.scopes
      .filter((option) => option.placement === placement)
      .map((option) => option.label)
  }

  beforeEach(() => {
    mocks.readActiveTeams.mockImplementation(
      async (_tenantId: string, ids: string[]) =>
        ids.map((id) => ({ id, name: names[id]! }))
    )
  })

  it.each([
    {
      who: 'an admin with no teams',
      teams: [],
      admin: true,
      tabs: ['Everyone', 'Mine'],
      overflow: ['My projects'],
      opens: 'everyone',
    },
    {
      who: 'a member on two teams',
      teams: ['team_a', 'team_b'],
      admin: false,
      tabs: ['For you', 'Mine', 'Alpha', 'Beta'],
      overflow: ['My projects', 'Everyone'],
      opens: 'for-you',
    },
    {
      who: 'a member on three teams',
      teams: ['team_a', 'team_b', 'team_c'],
      admin: false,
      tabs: ['For you', 'Mine', 'Alpha', 'Beta'],
      overflow: ['Gamma', 'My projects', 'Everyone'],
      opens: 'for-you',
    },
    {
      who: 'a member with no team',
      teams: [],
      admin: false,
      tabs: ['For you', 'Mine'],
      overflow: ['My projects', 'Everyone'],
      opens: 'for-you',
    },
  ])('offers $who their views', async (expected) => {
    const result = await feed(viewer(expected.teams, expected.admin))

    expect(result.error).toBeNull()
    expect(placed(result, 'tab')).toEqual(expected.tabs)
    expect(placed(result, 'overflow')).toEqual(expected.overflow)
    expect(result.data?.recentlyCompleted.scope).toBe(expected.opens)
    expect(mocks.readClosedFeed).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: expected.opens,
        memberTeamIds: expected.teams,
      })
    )
  })

  it('keeps old My projects links working', async () => {
    const result = await feed(viewer([]), 'projects')

    expect(result.data?.recentlyCompleted.scope).toBe('projects')
  })

  it('adds a readable team a link names to the overflow', async () => {
    const result = await feed(viewer(['team_a']), 'team:team_open')

    expect(result.data?.recentlyCompleted.scope).toBe('team:team_open')
    expect(placed(result, 'overflow')).toContain('Open')
  })

  it.each([
    ['a forged team', 'team:xyz', false],
    ['For you for an admin', 'for-you', true],
  ] as const)('refuses %s without reading the feed', async (_, scope, admin) => {
    const result = await feed(viewer(['team_a'], admin), scope)

    expect(result.error?.code).toBe('projects/invalid-issue-filter')
    expect(mocks.readClosedFeed).not.toHaveBeenCalled()
  })
})

describe('Completed goals, releases and the quiet-day window', () => {
  const access = {
    scope: {
      unrestricted: true,
      readableIds: new Set<string>(),
      writableIds: new Set<string>(),
      hiddenIds: [],
    },
  }
  const storedProject = {
    id: 'prj_1',
    key: 'PROJ',
    name: 'Projects',
    manualIdentity: null,
    detectedIdentity: null,
  }
  const ago = (seconds: number) => Math.floor(Date.now() / 1000) - seconds
  const HOUR = 3600
  const closed = (id: string, hoursAgo: number, goalId?: string) => ({
    id,
    identifier: id,
    title: id,
    completedAt: ago(hoursAgo * HOUR),
    project: storedProject,
    goal: goalId ? { id: goalId, key: goalId, name: goalId } : null,
    team: null,
    personId: null,
    runCreatedByUserId: null,
    modelKey: null,
    canonicalModelKey: null,
    rawModelIdentifier: null,
    harnessKey: null,
  })
  const feedOf = (...issues: ReturnType<typeof closed>[]) => ({
    counts: { issues: issues.length, agents: 0, people: 0 },
    issues,
  })
  const goal = (id: string, hoursAgo: number, issues: unknown[] = []) => ({
    id,
    key: id,
    name: `Goal ${id}`,
    completedAt: ago(hoursAgo * HOUR),
    project: storedProject,
    team: null,
    issues,
  })
  const release = (id: string, hoursAgo: number, personId = 'usr_1') => ({
    id,
    name: `Release ${id}`,
    version: '1.2.0',
    completedAt: ago(hoursAgo * HOUR),
    project: storedProject,
    personId,
  })

  async function feed(modules = ['issues', 'goals', 'projects']) {
    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1' },
      modules,
      access
    )
    expect(result.error).toBeNull()
    return result.data!.recentlyCompleted
  }

  const windows = () =>
    mocks.readClosedFeed.mock.calls.map(([input]) => input.windowSeconds)

  it('reads once when the day already fills three rows', async () => {
    mocks.readClosedFeed.mockResolvedValue(
      feedOf(closed('a', 1), closed('b', 2), closed('c', 3, 'g'))
    )

    const result = await feed()

    expect(result.windowSeconds).toBe(86400)
    expect(mocks.readClosedFeed).toHaveBeenCalledTimes(1)
    expect(mocks.readCompletedHighlights).toHaveBeenCalledTimes(1)
  })

  it('widens a quiet day to seven days with one more read', async () => {
    const day = feedOf(closed('a', 1))
    const week = feedOf(
      closed('a', 1),
      ...Array.from({ length: 8 }, (_, index) => closed(`w${index}`, 48, 'g'))
    )
    mocks.readClosedFeed.mockImplementation(async (input) =>
      input.windowSeconds === 604800 ? week : day
    )
    mocks.readCompletedHighlights.mockResolvedValue({
      goals: [],
      releases: [release('old', 72)],
    })

    const result = await feed()

    expect(result.windowSeconds).toBe(604800)
    expect(windows()).toEqual([undefined, 604800])
    expect(mocks.readCompletedHighlights).toHaveBeenCalledTimes(1)
    expect(result.counts).toMatchObject({ issues: 9, goals: 0, releases: 1 })
    expect(result.rows.map((row) => row.type)).toEqual([
      'issue',
      'rollup',
      'release',
    ])
  })

  it('leaves a goal or release older than a day out of the day', async () => {
    mocks.readClosedFeed.mockResolvedValue(
      feedOf(closed('a', 1), closed('b', 2), closed('c', 3, 'g'))
    )
    mocks.readCompletedHighlights.mockResolvedValue({
      goals: [goal('old', 30)],
      releases: [release('old', 30)],
    })

    const result = await feed()

    expect(result.windowSeconds).toBe(86400)
    expect(result.counts).toMatchObject({ goals: 0, releases: 0 })
    expect(result.rows.every((row) => row.type === 'issue')).toBe(true)
  })

  it('judges a quiet day after the goal row absorbs its issues', async () => {
    mocks.readClosedFeed.mockResolvedValue(
      feedOf(closed('a', 1, 'g'), closed('b', 2, 'g'), closed('c', 3, 'g'))
    )
    mocks.readCompletedHighlights.mockResolvedValue({
      goals: [goal('g', 1)],
      releases: [],
    })

    const result = await feed()

    expect(result.windowSeconds).toBe(604800)
    expect(result.rows.map((row) => row.key)).toEqual(['goal-completed:g'])
    // The issues are still counted; only their rows are replaced.
    expect(result.counts).toMatchObject({ issues: 3, goals: 1 })
  })

  it('gives goal rows their contributors and release rows their releaser', async () => {
    mocks.readCompletedHighlights.mockResolvedValue({
      goals: [
        goal('g', 1, [
          { ...closed('a', 1), runCreatedByUserId: 'usr_1' },
          { ...closed('b', 2), modelKey: 'model-1' },
        ]),
      ],
      releases: [release('r', 2)],
    })
    mocks.listModels.mockResolvedValue({
      data: [{ key: 'model-1', name: 'Model One', aliases: [] }],
      error: null,
    })
    mocks.retrieveUser.mockResolvedValue({
      data: { first_name: 'Jo', last_name: 'Henry', avatar: null },
      error: null,
    })

    const result = await feed()

    expect(mocks.retrieveUser).toHaveBeenCalledTimes(1)
    expect(result.rows).toMatchObject([
      {
        type: 'goal',
        issueCount: 2,
        attribution: {
          people: [{ userId: 'usr_1', name: 'Jo Henry' }],
          models: [{ key: 'model-1', name: 'Model One' }],
        },
      },
      {
        type: 'release',
        releaseId: 'r',
        version: '1.2.0',
        attribution: { people: [{ userId: 'usr_1' }], peopleCount: 1 },
      },
    ])
  })

  it.each([
    [['issues'], { goals: false, releases: false }],
    [['issues', 'goals'], { goals: true, releases: false }],
    [['issues', 'projects'], { goals: false, releases: true }],
  ])('reads only what %j enables', async (modules, enabled) => {
    await feed(modules)

    expect(mocks.readCompletedHighlights).toHaveBeenCalledWith(
      expect.objectContaining({ windowSeconds: 604800 }),
      enabled
    )
  })

  it('passes the viewer’s readable projects to the goal and release reads', async () => {
    await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1' },
      ['issues', 'goals', 'projects'],
      {
        scope: {
          unrestricted: false,
          readableIds: new Set(['prj_1']),
          writableIds: new Set<string>(),
          hiddenIds: ['prj_secret'],
        },
      }
    )

    expect(mocks.readCompletedHighlights).toHaveBeenCalledWith(
      expect.objectContaining({
        readableProjectIds: ['prj_1'],
        readableTeamIds: [],
        scope: 'for-you',
      }),
      expect.anything()
    )
  })
})
