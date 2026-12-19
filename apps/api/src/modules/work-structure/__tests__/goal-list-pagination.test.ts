import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ findFirst: vi.fn(), findMany: vi.fn() }))
vi.mock('../../../db/index.js', () => ({ prisma: { goal: db } }))
import { listOrganizationGoals } from '../goal-list.repository.js'

describe('Goals pagination', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    db.findMany.mockResolvedValue([])
  })

  it('applies the authorized project scope and user filters before taking a page', async () => {
    db.findFirst.mockResolvedValue({ id: 'goal_2', createdAt: 42n, position: 7, key: 'GOAL-9' })
    await listOrganizationGoals('tenant_1', {
      projectId: 'prj_1', readableProjectIds: ['prj_1'], status: 'open',
      teamId: 'team_1', ownerUserId: 'user_1', limit: 25, after: 'goal_2',
    })
    const scope = {
      tenantId: 'tenant_1', deletedAt: null, status: 'open',
      teamId: 'team_1', ownerUserId: 'user_1', projectId: 'prj_1',
      AND: [{ projectId: { in: ['prj_1'] } }],
    }
    expect(db.findFirst).toHaveBeenCalledWith({
      where: { ...scope, id: 'goal_2' }, select: { id: true, createdAt: true, position: true, key: true },
    })
    expect(db.findMany).toHaveBeenCalledWith({
      where: { ...scope, AND: [
        { projectId: { in: ['prj_1'] } },
        {
          OR: [
            { position: { gt: 7 } },
            { position: 7, key: { gt: 'GOAL-9' } },
            { position: 7, key: 'GOAL-9', id: { gt: 'goal_2' } },
          ],
        },
      ] },
      orderBy: [{ position: 'asc' }, { key: 'asc' }, { id: 'asc' }],
      take: 26,
    })
  })

  it('does not widen the collection when a scoped cursor cannot be found', async () => {
    db.findFirst.mockResolvedValue(null)
    expect(await listOrganizationGoals('tenant_1', {
      after: 'inaccessible', limit: 25, readableProjectIds: ['prj_1'],
    })).toEqual([])
    expect(db.findMany).not.toHaveBeenCalled()
  })

  it('keeps the project scope and search filter on the first page', async () => {
    db.findMany.mockResolvedValueOnce([
      { id: 'goal_2', name: 'Launch', key: 'launch', summary: null, projectId: 'prj_1' },
    ])

    const page = await listOrganizationGoals('tenant_1', {
      readableProjectIds: ['prj_1'],
      q: 'launch',
      limit: 25,
    })

    expect(db.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant_1',
        deletedAt: null,
        AND: [
          { projectId: { in: ['prj_1'] } },
          {
            OR: [
              { name: { contains: 'launch', mode: 'insensitive' } },
              { key: { contains: 'launch', mode: 'insensitive' } },
              { summary: { contains: 'launch', mode: 'insensitive' } },
            ],
          },
        ],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 26,
    })
    expect(page).toHaveLength(1)
    expect(page[0]).toMatchObject({ id: 'goal_2', projectId: 'prj_1', name: 'Launch' })
  })

  it('keeps a search filter when paging with a cursor', async () => {
    db.findFirst.mockResolvedValue({ id: 'goal_2', createdAt: 42n, position: 7, key: 'GOAL-9' })
    await listOrganizationGoals('tenant_1', {
      projectId: 'prj_1', q: 'launch', limit: 25, after: 'goal_2',
    })
    expect(db.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        tenantId: 'tenant_1',
        projectId: 'prj_1',
        id: 'goal_2',
      }),
      select: { id: true, createdAt: true, position: true, key: true },
    }))
    expect(db.findMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        projectId: 'prj_1',
        AND: [
          {
            OR: [
              { name: { contains: 'launch', mode: 'insensitive' } },
              { key: { contains: 'launch', mode: 'insensitive' } },
              { summary: { contains: 'launch', mode: 'insensitive' } },
            ],
          },
          {
            OR: [
              { position: { gt: 7 } },
              { position: 7, key: { gt: 'GOAL-9' } },
              { position: 7, key: 'GOAL-9', id: { gt: 'goal_2' } },
            ],
          },
        ],
      }),
      orderBy: [{ position: 'asc' }, { key: 'asc' }, { id: 'asc' }],
      take: 26,
    })
  })
})
