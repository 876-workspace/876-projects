import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma } = vi.hoisted(() => ({
  prisma: {
    issue: { findMany: vi.fn() },
    execution: { findMany: vi.fn() },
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
})

describe('assigned Issues', () => {
  it('filters by tenant, assignee, live rows and the open workflow states', async () => {
    await repository.listAssignedMyWorkIssues('ten_1', 'usr_1', OPEN, everyone)

    expect(prisma.issue.findMany.mock.calls[0]![0].where).toEqual({
      tenantId: 'ten_1',
      deletedAt: null,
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
  it('uses queued and running Executions on my Runs, falling back to the Run Issue', async () => {
    prisma.execution.findMany.mockResolvedValue([
      {
        id: 'agex_a',
        status: 'running',
        startedAt: 10n,
        assignedIssueId: 'iss_assigned',
        run: { issueId: 'iss_run' },
      },
      {
        id: 'agex_b',
        status: 'queued',
        startedAt: null,
        assignedIssueId: null,
        run: { issueId: 'iss_run' },
      },
    ])
    prisma.issue.findMany.mockImplementationOnce(async () => [
      match('iss_assigned', 'none', 1),
      match('iss_run', 'none', 1),
    ])

    const result = await repository.listAgentWorkMyWorkIssues(
      'ten_1',
      'usr_1',
      OPEN,
      everyone
    )

    expect(prisma.execution.findMany.mock.calls[0]![0].where).toEqual({
      tenantId: 'ten_1',
      status: { in: ['queued', 'running'] },
      run: { createdByUserId: 'usr_1' },
    })
    expect(prisma.issue.findMany.mock.calls[0]![0].where.AND).toEqual([
      { id: { in: ['iss_assigned', 'iss_run'] } },
    ])
    expect(
      Object.fromEntries(result.rows.map((row) => [row.id, row.execution.id]))
    ).toEqual({ iss_assigned: 'agex_a', iss_run: 'agex_b' })
  })

  it('shows the running Execution when an Issue also has a queued one', async () => {
    prisma.execution.findMany.mockResolvedValue([
      {
        id: 'agex_queued',
        status: 'queued',
        startedAt: null,
        assignedIssueId: 'iss_1',
        run: { issueId: 'iss_1' },
      },
      {
        id: 'agex_running',
        status: 'running',
        startedAt: 5n,
        assignedIssueId: 'iss_1',
        run: { issueId: 'iss_1' },
      },
    ])
    prisma.issue.findMany.mockImplementationOnce(async () => [
      match('iss_1', 'none', 1),
    ])

    const result = await repository.listAgentWorkMyWorkIssues(
      'ten_1',
      'usr_1',
      OPEN,
      everyone
    )

    expect(result.rows.map((row) => row.execution.id)).toEqual(['agex_running'])
  })

  it('reads no Issues when none of my Executions is active', async () => {
    const result = await repository.listAgentWorkMyWorkIssues(
      'ten_1',
      'usr_1',
      OPEN,
      everyone
    )

    expect(result).toEqual({ rows: [], totalCount: 0 })
    expect(prisma.issue.findMany).not.toHaveBeenCalled()
  })
})
