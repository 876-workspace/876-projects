import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma } = vi.hoisted(() => ({
  prisma: { goal: { findMany: vi.fn(), count: vi.fn() } },
}))

vi.mock('../../../db/index.js', () => ({ prisma }))

const repository = await import('../calendar.repository.js')

beforeEach(() => vi.resetAllMocks())

describe('assigned Goals', () => {
  it('selects open Goals belonging to the person or their Teams only within readable Projects', async () => {
    prisma.goal.count.mockResolvedValue(1)
    prisma.goal.findMany.mockResolvedValue([
      { id: 'goal_combined', ownerUserId: 'usr_1', teamId: 'team_a' },
    ])
    const result = await repository.listMyWorkGoals('ten_1', 'usr_1', {
      readableProjectIds: ['prj_visible'],
      allowUnassignedWorkspace: false,
      memberTeamIds: ['team_a'],
    })
    expect(result.totalCount).toBe(1)
    expect(result.rows).toHaveLength(1)
    const where = {
      tenantId: 'ten_1',
      deletedAt: null,
      status: 'open',
      projectId: { in: ['prj_visible'] },
      project: { archivedAt: null },
      OR: [{ ownerUserId: 'usr_1' }, { teamId: { in: ['team_a'] } }],
    }
    expect(prisma.goal.count).toHaveBeenCalledWith({ where })
    expect(prisma.goal.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, take: 50 })
    )
  })
})
