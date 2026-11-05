import { beforeEach, describe, expect, it, vi } from 'vitest'

const reaction = vi.hoisted(() => ({
  findFirst: vi.fn(),
  createMany: vi.fn(),
  deleteMany: vi.fn(),
  findMany: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({ prisma: { reaction } }))

const repository = await import('../reactions.repository.js')
const base = {
  id: 'rxn_1',
  tenantId: 'ten_a',
  subjectType: 'issue_comment' as const,
  subjectId: 'cmt_1',
  emoji: '👍',
  userId: 'usr_1',
  createdAt: 1n,
}

beforeEach(() => vi.resetAllMocks())

describe('setReaction', () => {
  it('adds once and tolerates duplicates', async () => {
    reaction.findFirst.mockResolvedValue(null)
    expect(await repository.setReaction({ ...base, active: true })).toBe(true)
    expect(reaction.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true })
    )
    reaction.createMany.mockClear()
    reaction.findFirst.mockResolvedValue({ id: 'rxn_1' })
    expect(await repository.setReaction({ ...base, active: true })).toBe(true)
    expect(reaction.createMany).not.toHaveBeenCalled()
  })

  it('removes only when present and flips without an explicit state', async () => {
    reaction.findFirst.mockResolvedValue(null)
    expect(await repository.setReaction({ ...base, active: false })).toBe(false)
    expect(reaction.deleteMany).not.toHaveBeenCalled()
    reaction.findFirst.mockResolvedValue({ id: 'rxn_1' })
    expect(await repository.setReaction({ ...base, active: undefined })).toBe(false)
    expect(reaction.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ tenantId: 'ten_a', userId: 'usr_1' }),
    })
  })

  it('scopes batch reads by tenant and skips empty pages', async () => {
    expect(await repository.listForSubjects('ten_a', 'status_update', [])).toEqual([])
    expect(reaction.findMany).not.toHaveBeenCalled()
    reaction.findMany.mockResolvedValue([])
    await repository.listForSubjects('ten_a', 'status_update', ['su_1'])
    expect(reaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'ten_a', subjectType: 'status_update', subjectId: { in: ['su_1'] } },
      })
    )
  })
})
