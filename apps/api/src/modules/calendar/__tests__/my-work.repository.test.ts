import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma } = vi.hoisted(() => ({
  prisma: {
    issue: { findMany: vi.fn() },
    goal: { findMany: vi.fn(), count: vi.fn() },
    execution: { findMany: vi.fn() },
    run: { findMany: vi.fn() },
    issueEvent: { findMany: vi.fn() },
  },
}))

vi.mock('../../../db/index.js', () => ({ prisma }))

const repository = await import('../calendar.repository.js')

const everyone = { readableProjectIds: null, allowUnassignedWorkspace: true }
const OPEN = ['wfs_open']

function match(id: string, priority: string, updatedAt: number) {
  return { id, priority, updatedAt: BigInt(updatedAt) }
}

function full(id: string) {
  return {
    id,
    projectId: 'prj_1',
    identifier: id.toUpperCase(),
    title: id,
    status: 'todo',
    workflowStateId: 'wfs_open',
    priority: 'none',
    dueDate: null,
    plannedStartDate: null,
    plannedFinishDate: null,
    updatedAt: 1n,
    project: { key: 'APL' },
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  prisma.issue.findMany.mockImplementation(
    async (args: {
      select: Record<string, unknown>
      where: { id?: { in: string[] } }
    }) =>
      'priority' in args.select && !('title' in args.select)
        ? []
        : (args.where.id?.in ?? []).map(full)
  )
  prisma.execution.findMany.mockResolvedValue([])
  prisma.run.findMany.mockResolvedValue([])
  prisma.issueEvent.findMany.mockResolvedValue([])
})

describe('assigned Issues', () => {
  it('filters by tenant, assignee, live rows and the open workflow states', async () => {
    await repository.listAssignedMyWorkIssues('ten_1', 'usr_1', OPEN, everyone)

    expect(prisma.issue.findMany.mock.calls[0]![0].where).toEqual({
      tenantId: 'ten_1',
      deletedAt: null,
      archivedAt: null,
      workflowStateId: { in: ['wfs_open'] },
      AND: [{ assigneeUserId: 'usr_1' }],
    })
  })

  it('ranks urgent first, then newest, keeps 50 and counts them all', async () => {
    const matches = [
      match('none_new', 'none', 900),
      match('urgent_old', 'urgent', 100),
      match('urgent_new', 'urgent', 500),
      match('high', 'high', 300),
      ...Array.from({ length: 60 }, (_, index) =>
        match(`low_${index}`, 'low', index)
      ),
    ]
    prisma.issue.findMany.mockImplementationOnce(async () => matches)

    const result = await repository.listAssignedMyWorkIssues(
      'ten_1',
      'usr_1',
      OPEN,
      everyone
    )

    expect(result.totalCount).toBe(64)
    expect(result.rows).toHaveLength(50)
    expect(result.rows.slice(0, 3).map((row) => row.id)).toEqual([
      'urgent_new',
      'urgent_old',
      'high',
    ])
    expect(result.rows[0]!.projectKey).toBe('APL')
    // Only the ranked ids load full rows.
    expect(prisma.issue.findMany.mock.calls[1]![0].where.id.in).toHaveLength(50)
  })

  it('restricts to readable projects, and to unassigned work only when shared scope is readable', async () => {
    await repository.listAssignedMyWorkIssues('ten_1', 'usr_1', OPEN, {
      readableProjectIds: ['prj_1', 'prj_2'],
      allowUnassignedWorkspace: false,
    })
    await repository.listAssignedMyWorkIssues('ten_1', 'usr_1', OPEN, {
      readableProjectIds: ['prj_1'],
      allowUnassignedWorkspace: true,
    })

    expect(prisma.issue.findMany.mock.calls[0]![0].where.AND[0]).toEqual({
      OR: [{ projectId: { in: ['prj_1', 'prj_2'] } }],
    })
    expect(prisma.issue.findMany.mock.calls[1]![0].where.AND[0]).toEqual({
      OR: [{ projectId: { in: ['prj_1'] } }, { projectId: null }],
    })
  })
})

describe('team work and Goals', () => {
  it('intersects membership, visibility, project scope and live status for Team Issues', async () => {
    await repository.listTeamMyWorkIssues('ten_1', 'usr_1', OPEN, {
      readableProjectIds: ['prj_visible'], allowUnassignedWorkspace: true,
      readableTeamIds: ['team_a', 'team_visible_only'], memberTeamIds: ['team_a'],
    })
    const { where } = prisma.issue.findMany.mock.calls[0]![0]
    expect(where).toMatchObject({ archivedAt: null, deletedAt: null, AND: [
      { OR: [{ projectId: { in: ['prj_visible'] } }, { projectId: null }] },
      { OR: [{ teamId: null }, { teamId: { in: ['team_a', 'team_visible_only'] } }] },
      { teamId: { in: ['team_a'] }, OR: [{ assigneeUserId: null }, { assigneeUserId: { not: 'usr_1' } }] },
    ] })
  })

  it('selects open Goals belonging to the person or their Teams only within readable Projects', async () => {
    prisma.goal.count.mockResolvedValue(1)
    prisma.goal.findMany.mockResolvedValue([{ id: 'goal_combined', ownerUserId: 'usr_1', teamId: 'team_a' }])
    const result = await repository.listMyWorkGoals('ten_1', 'usr_1', {
      readableProjectIds: ['prj_visible'], allowUnassignedWorkspace: false, memberTeamIds: ['team_a'],
    })
    expect(result.totalCount).toBe(1)
    expect(result.rows).toHaveLength(1)
    const where = {
      tenantId: 'ten_1', deletedAt: null, status: 'open', projectId: { in: ['prj_visible'] },
      project: { archivedAt: null },
      OR: [{ ownerUserId: 'usr_1' }, { teamId: { in: ['team_a'] } }],
    }
    expect(prisma.goal.count).toHaveBeenCalledWith({ where })
    expect(prisma.goal.findMany).toHaveBeenCalledWith(expect.objectContaining({ where, take: 50 }))
  })
})

describe('created Issues', () => {
  it('finds my agents through one Execution query joined to Runs', async () => {
    prisma.execution.findMany.mockResolvedValue([
      { id: 'agex_1' },
      { id: 'agex_2' },
    ])

    await repository.listCreatedMyWorkIssues('ten_1', 'usr_1', OPEN, everyone)

    expect(prisma.execution.findMany).toHaveBeenCalledTimes(1)
    expect(prisma.execution.findMany.mock.calls[0]![0].where).toEqual({
      tenantId: 'ten_1',
      run: { createdByUserId: 'usr_1' },
    })
    expect(prisma.issue.findMany.mock.calls[0]![0].where.AND).toEqual([
      {
        OR: [
          { creatorUserId: 'usr_1' },
          {
            creatorActorType: 'agent',
            creatorActorId: { in: ['agex_1', 'agex_2'] },
          },
        ],
      },
    ])
  })

  it('matches only my own creations when I launched no agents', async () => {
    await repository.listCreatedMyWorkIssues('ten_1', 'usr_1', OPEN, everyone)

    expect(prisma.issue.findMany.mock.calls[0]![0].where.AND).toEqual([
      { OR: [{ creatorUserId: 'usr_1' }] },
    ])
  })
})

describe('agent work', () => {
  it('lists every live worker issue under one orchestrator and falls back to the Run issue', async () => {
    const executions = [
      {
        id: 'a',
        status: 'running',
        startedAt: 1n,
        assignedIssueId: 'iss_1',
        run: { issueId: 'iss_root' },
      },
      {
        id: 'b',
        status: 'running',
        startedAt: 2n,
        assignedIssueId: 'iss_2',
        run: { issueId: 'iss_root' },
      },
      {
        id: 'c',
        status: 'running',
        startedAt: 3n,
        assignedIssueId: null,
        run: { issueId: 'iss_root' },
      },
    ]
    prisma.issue.findMany.mockImplementationOnce(async () => [
      match('iss_1', 'none', 1),
      match('iss_2', 'none', 1),
      match('iss_root', 'none', 1),
    ])
    const result = await repository.listAgentWorkMyWorkIssues(
      'ten_1',
      OPEN,
      everyone,
      executions as never
    )
    expect(result.totalCount).toBe(3)
    expect(
      Object.fromEntries(result.rows.map((row) => [row.id, row.execution.id]))
    ).toEqual({ iss_1: 'a', iss_2: 'b', iss_root: 'c' })
  })

  it('reads no Issues when none of my Executions is live', async () => {
    const result = await repository.listAgentWorkMyWorkIssues(
      'ten_1',
      OPEN,
      everyone,
      []
    )
    expect(result).toEqual({ rows: [], totalCount: 0 })
    expect(prisma.issue.findMany).not.toHaveBeenCalled()
  })

  it('uses the latest live execution when multiple agents share an Issue', async () => {
    const executions = [
      {
        id: 'older',
        status: 'running',
        startedAt: 1n,
        assignedIssueId: 'iss_1',
        run: { issueId: 'iss_1' },
      },
      {
        id: 'newer',
        status: 'running',
        startedAt: 2n,
        assignedIssueId: 'iss_1',
        run: { issueId: 'iss_1' },
      },
    ]
    prisma.issue.findMany.mockImplementationOnce(async () => [
      match('iss_1', 'none', 1),
    ])
    const result = await repository.listAgentWorkMyWorkIssues(
      'ten_1',
      OPEN,
      everyone,
      executions as never
    )
    expect(result.totalCount).toBe(1)
    expect(result.rows.map((row) => row.execution.id)).toEqual(['newer'])
  })
})

describe('in-progress Issues', () => {
  it('matches my Issues in started workflow states only', async () => {
    await repository.listInProgressMyWorkIssues(
      'ten_1',
      'usr_1',
      ['wfs_started'],
      everyone
    )

    expect(prisma.issue.findMany.mock.calls[0]![0].where).toMatchObject({
      workflowStateId: { in: ['wfs_started'] },
      AND: [{ assigneeUserId: 'usr_1' }],
    })
  })
})

describe('due Issues', () => {
  it('matches my open Issues due before the cut-off, overdue ones included', async () => {
    await repository.listDueMyWorkIssues('ten_1', 'usr_1', OPEN, everyone, 1_000)

    expect(prisma.issue.findMany.mock.calls[0]![0].where.AND).toEqual([
      { assigneeUserId: 'usr_1', dueDate: { not: null, lt: 1000n } },
    ])
  })
})

describe('delegated Runs', () => {
  const issue = {
    ...full('iss_1'),
    completedAt: null,
    workflowState: { name: 'Done', category: 'completed' },
  }

  it('reads Runs I created that are live or recently ended, with their newest Execution', async () => {
    prisma.run.findMany.mockResolvedValue([
      {
        id: 'run_1',
        status: 'implementing',
        completedAt: null,
        issue,
        executions: [{ id: 'ex_1', status: 'running', startedAt: 5n }],
        decisions: [{ id: 'dec_1' }],
      },
      {
        id: 'run_2',
        status: 'verifying',
        completedAt: null,
        issue,
        executions: [],
        decisions: [],
      },
    ])

    const rows = await repository.listDelegatedMyWorkRuns(
      'ten_1',
      'usr_1',
      everyone,
      1_000_000
    )

    const args = prisma.run.findMany.mock.calls[0]![0]
    expect(args.where.tenantId).toBe('ten_1')
    expect(args.where.createdByUserId).toBe('usr_1')
    expect(args.where.OR).toEqual([
      { status: { notIn: ['completed', 'canceled', 'failed'] } },
      { updatedAt: { gte: BigInt(1_000_000 - 7 * 24 * 60 * 60) } },
    ])
    expect(args.select.decisions.where.status).toBe('proposed')
    expect(rows.map((row) => [row.runId, row.hasOpenDecision])).toEqual([
      ['run_1', true],
      ['run_2', false],
    ])
    expect(rows[0]!.latestExecution).toEqual({
      id: 'ex_1',
      status: 'running',
      startedAt: 5n,
    })
    expect(rows[1]!.latestExecution).toBeNull()
    expect(rows[0]!.issue.projectKey).toBe('APL')
  })

  it('reports which closed Issues an agent closed, by their latest closing event', async () => {
    prisma.issueEvent.findMany.mockResolvedValue([
      { issueId: 'iss_a', actorType: 'agent', createdAt: 9n },
      { issueId: 'iss_a', actorType: 'user', createdAt: 3n },
      { issueId: 'iss_b', actorType: 'user', createdAt: 8n },
    ])

    const ids = await repository.listAgentClosedIssueIds('ten_1', [
      'iss_a',
      'iss_b',
    ])

    expect([...ids]).toEqual(['iss_a'])
    expect(await repository.listAgentClosedIssueIds('ten_1', [])).toEqual(
      new Set()
    )
  })
})

describe('completed today', () => {
  const completed = (id: string) => ({
    ...full(id),
    completedAt: 100n,
    workflowState: { name: 'Done', category: 'completed' },
  })

  it('finds closings by me or by an Execution on a Run I created, inside the window', async () => {
    prisma.execution.findMany.mockResolvedValue([{ id: 'agex_1' }])
    prisma.issueEvent.findMany.mockResolvedValue([
      { issueId: 'iss_me', actorUserId: 'usr_1', createdAt: 300n },
      { issueId: 'iss_agent', actorUserId: null, createdAt: 200n },
      { issueId: 'iss_me', actorUserId: 'usr_1', createdAt: 100n },
    ])
    prisma.issue.findMany.mockResolvedValue([
      completed('iss_agent'),
      completed('iss_me'),
    ])

    const result = await repository.listCompletedMyWorkIssues(
      'ten_1',
      'usr_1',
      everyone,
      50,
      400
    )

    expect(prisma.issueEvent.findMany.mock.calls[0]![0].where).toEqual({
      tenantId: 'ten_1',
      type: 'closed',
      createdAt: { gte: 50n, lte: 400n },
      OR: [
        { actorUserId: 'usr_1' },
        { actorType: 'agent', actorId: { in: ['agex_1'] } },
      ],
    })
    expect(prisma.issue.findMany.mock.calls[0]![0].where.workflowState).toEqual(
      { category: 'completed' }
    )
    expect(
      result.rows.map((row) => [row.issue.id, row.completedBy, row.completedAt])
    ).toEqual([
      ['iss_me', 'me', 300n],
      ['iss_agent', 'agent', 200n],
    ])
    expect(result.totalCount).toBe(2)
  })

  it('skips the Issue query when nothing was closed', async () => {
    const result = await repository.listCompletedMyWorkIssues(
      'ten_1',
      'usr_1',
      everyone,
      50,
      400
    )

    expect(result).toEqual({ rows: [], totalCount: 0 })
    expect(prisma.issue.findMany).not.toHaveBeenCalled()
  })
})
