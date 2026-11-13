import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), deleteMany: vi.fn() }))
vi.mock('../../../db/index.js', () => ({
  get prisma() {
    return { softwareEntityRelation: mocks }
  },
}))
vi.mock('../../docs/index.js', () => ({}))

import { listRelations, removeRelation } from '../software.repository.js'

beforeEach(() => vi.resetAllMocks())

describe('software relation repository scope', () => {
  it('reads both directions in the tenant with the owning Project IDs', async () => {
    mocks.findMany.mockResolvedValue([])
    await listRelations('ten_1', 'swent_1')
    expect(mocks.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        OR: [{ fromEntityId: 'swent_1' }, { toEntityId: 'swent_1' }],
      },
      include: {
        fromEntity: {
          select: { id: true, key: true, name: true, projectId: true },
        },
        toEntity: {
          select: { id: true, key: true, name: true, projectId: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    })
  })
  it('constrains removal by tenant, relation, source entity and source Project', async () => {
    mocks.deleteMany.mockResolvedValue({ count: 1 })
    expect(await removeRelation('ten_1', 'prj_a', 'swent_a', 'rel_1')).toEqual({
      count: 1,
    })
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: {
        id: 'rel_1',
        tenantId: 'ten_1',
        fromEntityId: 'swent_a',
        fromEntity: { projectId: 'prj_a' },
      },
    })
  })
})
