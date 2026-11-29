import { beforeEach, describe, expect, it, vi } from 'vitest'

const follower = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findMany: vi.fn(),
  upsert: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({ prisma: { follower } }))

const repository = await import('../followers.repository.js')
const seed = { subjectType: 'work-item', subjectId: 'iss_1', userId: 'usr_1' }

beforeEach(() => vi.resetAllMocks())

describe('sticky unsubscribe', () => {
  it('records an opt-out even before an automatic follow exists', async () => {
    follower.findUnique.mockResolvedValue(null)
    expect(await repository.removeFollow('ten_1', seed.subjectType, seed.subjectId, seed.userId, 'flw_1', 1n)).toBe(false)
    expect(follower.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ ...seed, tenantId: 'ten_1', unsubscribed: true }),
      update: { unsubscribed: true },
    }))
  })

  it('leaves an opt-out untouched on automatic follow and clears it on explicit follow', async () => {
    await repository.upsertFollows({ follower } as never, {
      tenantId: 'ten_1', follows: [seed], id: () => 'flw_1', createdAt: 1n,
    })
    expect(follower.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ update: {} }))
    await repository.followOne('ten_1', { ...seed, id: 'flw_2', createdAt: 2n })
    expect(follower.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ update: { unsubscribed: false } }))
  })

  it('excludes opt-outs from follower lists', async () => {
    follower.findMany.mockResolvedValue([])
    await repository.listForSubject('ten_1', seed.subjectType, seed.subjectId, { limit: 25 })
    expect(follower.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenantId: 'ten_1', subjectType: seed.subjectType, subjectId: seed.subjectId, unsubscribed: false },
    }))
  })
})
