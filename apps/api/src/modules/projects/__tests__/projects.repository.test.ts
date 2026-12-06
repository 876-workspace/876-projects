import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMock = vi.hoisted(() => ({
  project: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
}))

vi.mock('../../../db/index.js', () => ({ prisma: prismaMock }))

import * as repository from '../projects.repository.js'

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.project.findMany.mockResolvedValue([])
  prismaMock.project.count.mockResolvedValue(0)
})

describe('projects repository membership filter', () => {
  it('omits the ProjectMember filter when memberUserId is not set', () => {
    const where = repository.buildWhereClause('ten_1', {})
    expect(where).toEqual({
      tenantId: 'ten_1',
      archivedAt: null,
    })
    expect('members' in where).toBe(false)
  })

  it('filters to projects with a matching ProjectMember by userId', async () => {
    await repository.list('ten_1', {
      limit: 25,
      memberUserId: 'usr_1',
    })
    await repository.count('ten_1', {
      memberUserId: 'usr_1',
    })

    const expectedWhere = {
      tenantId: 'ten_1',
      archivedAt: null,
      members: {
        some: {
          tenantId: 'ten_1',
          OR: [{ userId: 'usr_1' }],
        },
      },
    }
    expect(prismaMock.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expectedWhere })
    )
    expect(prismaMock.project.count).toHaveBeenCalledWith({
      where: expectedWhere,
    })
  })

  it('matches ProjectMember by either userId or membershipId when both are provided', async () => {
    await repository.list('ten_1', {
      limit: 25,
      memberUserId: 'usr_1',
      memberMembershipId: 'mem_1',
    })

    expect(prismaMock.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'ten_1',
          archivedAt: null,
          members: {
            some: {
              tenantId: 'ten_1',
              OR: [{ userId: 'usr_1' }, { membershipId: 'mem_1' }],
            },
          },
        },
      })
    )
  })
})
