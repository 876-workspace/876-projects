import type { CompletedScope } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readHomeLists: vi.fn(),
  resolveTenant: vi.fn(),
  readClosedFeed: vi.fn(),
  readCompletedHighlights: vi.fn(),
  loadTeamAccess: vi.fn(),
  listModelNames: vi.fn(),
  retrieveUser: vi.fn(),
}))

vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('./home-dashboard.closed-feed.repository.js', () => ({
  CLOSED_WINDOW_SECONDS: 86400,
  QUIET_WINDOW_SECONDS: 604800,
  readClosedFeed: mocks.readClosedFeed,
}))
vi.mock('./home-dashboard.completed-highlights.repository.js', () => ({
  readCompletedHighlights: mocks.readCompletedHighlights,
}))
vi.mock('./home-dashboard.lists.repository.js', () => ({
  HOME_ISSUE_LIMIT: 100,
  readHomeLists: mocks.readHomeLists,
}))
vi.mock('../teams/index.js', () => ({
  loadTeamAccess: mocks.loadTeamAccess,
}))
vi.mock('../ai-catalog/index.js', () => ({
  listModelNames: mocks.listModelNames,
}))

import { clearSharedCacheMemory } from '../../http/shared-cache.js'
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
}

const project = {
  id: 'prj_1',
  key: 'PROJ',
  name: 'Projects',
  manualIdentity: null,
  detectedIdentity: null,
  status: 'active',
  targetDate: null,
  updatedAt: 300,
}

function lists(
  overrides: {
    rows?: unknown[]
    blockedIds?: string[]
    projects?: unknown[]
    hasOpenStates?: boolean
  } = {}
) {
  const rows = overrides.rows ?? [openIssue]
  return {
    hasOpenStates: overrides.hasOpenStates ?? true,
    open: { total: 12, dueSoon: 1 },
    mine: {
      total: 12,
      rows,
      blockedIds: new Set(overrides.blockedIds ?? []),
    },
    projects: overrides.projects ?? [project],
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  clearSharedCacheMemory()
  mocks.resolveTenant.mockResolvedValue({ id: 'tenant_1' })
  mocks.readCompletedHighlights.mockResolvedValue({ goals: [], releases: [] })
  mocks.loadTeamAccess.mockResolvedValue({
    readable: [],
    member: [],
    activeTeams: [],
  })
  mocks.readClosedFeed.mockResolvedValue({
    counts: { issues: 0, agents: 0, people: 0 },
    issues: [],
  })
  mocks.readHomeLists.mockResolvedValue(lists())
  mocks.listModelNames.mockResolvedValue({ data: [], error: null })
  mocks.retrieveUser.mockResolvedValue({ data: null, error: null })
  vi.spyOn(providers.identity, 'createHostPlatformClient').mockReturnValue({
    users: { retrieve: mocks.retrieveUser },
  } as unknown as ReturnType<
    typeof providers.identity.createHostPlatformClient
  >)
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

  it('asks for the personal list and the member Projects of the person', async () => {
    await retrieveHomeDashboard('org_1', { assigneeUserId: 'user_1' }, [
      'issues',
      'projects',
    ])

    expect(mocks.readHomeLists).toHaveBeenCalledWith(
      'tenant_1',
      expect.objectContaining({
        assignee: 'user_1',
        readableTeamIds: undefined,
      }),
      {
        memberUserId: 'user_1',
        memberMembershipId: undefined,
        excludeIds: [],
      }
    )
  })

  it('refuses a tenant with no open workflow state', async () => {
    mocks.readHomeLists.mockResolvedValue(lists({ hasOpenStates: false }))

    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1' },
      ['issues']
    )

    expect(result.error?.code).toBe('projects/workflow-state-not-found')
  })

  it('orders my Issues by priority then newest, marks blockers and keeps 100', async () => {
    const row = (id: string, priority: string, updatedAt: number) => ({
      ...openIssue,
      id,
      priority,
      updatedAt,
    })
    mocks.readHomeLists.mockResolvedValue(
      lists({
        // As read: newest first, one more than is shown.
        rows: [
          ...Array.from({ length: 99 }, (_, index) =>
            row(`iss_low_${index}`, 'low', 1000 - index)
          ),
          row('iss_none', 'none', 20),
          row('iss_urgent', 'urgent', 10),
        ],
        blockedIds: ['iss_urgent'],
      })
    )

    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1' },
      ['issues']
    )
    const mine = result.data!.myIssues

    expect(mine).toHaveLength(100)
    expect(mine[0]).toMatchObject({ id: 'iss_urgent', blocked: true })
    expect(mine[1]).toMatchObject({ id: 'iss_low_0', blocked: false })
    expect(mine.map((issue) => issue.id)).not.toContain('iss_none')
  })

  it('omits issue and project reads when their modules are disabled', async () => {
    mocks.readHomeLists.mockResolvedValue(lists({ rows: [], projects: [] }))

    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1' },
      ['delivery']
    )

    expect(result.error).toBeNull()
    expect(mocks.readHomeLists).toHaveBeenCalledWith('tenant_1', null, null)
    expect(mocks.readClosedFeed).not.toHaveBeenCalled()
  })

  it('shows the five most recently updated of the open Projects', async () => {
    const open = Array.from({ length: 7 }, (_, index) => ({
      ...project,
      id: `prj_${index + 1}`,
      updatedAt: (index + 1) * 100,
    }))
    mocks.readHomeLists.mockResolvedValue(
      lists({
        projects: [
          ...open,
          { ...project, id: 'prj_done', status: 'completed', updatedAt: 900 },
          { ...project, id: 'prj_cut', status: 'canceled', updatedAt: 950 },
        ],
      })
    )

    const result = await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1' },
      ['projects']
    )

    expect(result.data?.projects.map((item) => item.id)).toEqual([
      'prj_7',
      'prj_6',
      'prj_5',
      'prj_4',
      'prj_3',
    ])
  })

  it('reads Projects of the signed-in person and never a hidden one', async () => {
    await retrieveHomeDashboard(
      'org_1',
      { assigneeUserId: 'user_1' },
      ['projects'],
      {
        actor: {
          kind: 'person',
          userId: 'user_signed_in',
          membershipId: 'mem_signed_in',
          executionId: null,
          delegatedProjectId: null,
        },
        scope: {
          unrestricted: false,
          readableIds: new Set(['prj_1']),
          writableIds: new Set<string>(),
          hiddenIds: ['prj_secret'],
        },
      }
    )

    expect(mocks.readHomeLists).toHaveBeenCalledWith('tenant_1', null, {
      memberUserId: 'user_signed_in',
      memberMembershipId: 'mem_signed_in',
      excludeIds: ['prj_secret'],
    })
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
    mocks.listModelNames.mockResolvedValue({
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

    // A name is kept for a few minutes; a person not found is asked again.
    mocks.retrieveUser.mockClear()
    await retrieveHomeDashboard(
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
      'usr_gone',
    ])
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
    mocks.loadTeamAccess.mockResolvedValue({
      member: memberTeams,
      readable: [...memberTeams, 'team_open'],
      // By name, as read.
      activeTeams: Object.entries(names).map(([id, name]) => ({ id, name })),
    })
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
  ] as const)(
    'refuses %s without reading the feed',
    async (_, scope, admin) => {
      const result = await feed(viewer(['team_a'], admin), scope)

      expect(result.error?.code).toBe('projects/invalid-issue-filter')
      expect(mocks.readClosedFeed).not.toHaveBeenCalled()
    }
  )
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
    closedByAgent: false,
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

  it('reads the week once and counts only the day when it fills three rows', async () => {
    mocks.readClosedFeed.mockResolvedValue(
      feedOf(
        { ...closed('a', 1), closedByAgent: true },
        closed('b', 2),
        closed('c', 3, 'g'),
        { ...closed('old', 48), closedByAgent: true }
      )
    )

    const result = await feed()

    expect(result.windowSeconds).toBe(86400)
    expect(result.counts).toMatchObject({ issues: 3, agents: 1, people: 0 })
    expect(mocks.readClosedFeed).toHaveBeenCalledTimes(1)
    expect(mocks.readClosedFeed).toHaveBeenCalledWith(
      expect.objectContaining({ windowSeconds: 604800 })
    )
    expect(mocks.readCompletedHighlights).toHaveBeenCalledTimes(1)
  })

  it('widens a quiet day to seven days without a further read', async () => {
    mocks.readClosedFeed.mockResolvedValue(
      feedOf(
        closed('a', 1),
        ...Array.from({ length: 8 }, (_, index) => closed(`w${index}`, 48, 'g'))
      )
    )
    mocks.readCompletedHighlights.mockResolvedValue({
      goals: [],
      releases: [release('old', 72)],
    })

    const result = await feed()

    expect(result.windowSeconds).toBe(604800)
    expect(mocks.readClosedFeed).toHaveBeenCalledTimes(1)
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
    mocks.listModelNames.mockResolvedValue({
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
