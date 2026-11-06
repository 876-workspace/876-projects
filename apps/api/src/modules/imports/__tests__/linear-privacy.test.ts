import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  prisma: { team: { findFirst: vi.fn() }, project: { findMany: vi.fn() } },
}))
vi.mock('../../../db/index.js', () => db)

const { findLinearPrivacyWidening } = await import('../linear-privacy.js')

const row = (teamKey: string, over: Record<string, unknown> = {}) => ({
  kind: 'work-item' as const,
  workItem: { title: 't', linear: { teamKey, projectName: 'Alpha' }, ...over },
})
const refs = {
  teams: [
    { id: 'l1', key: 'SEC', name: 'Security', private: true },
    { id: 'l2', key: 'ENG', name: 'Eng', private: false },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  db.prisma.project.findMany.mockResolvedValue([])
})

describe('findLinearPrivacyWidening', () => {
  it('blocks a private Linear Team that maps to a non-private 876 Team', async () => {
    db.prisma.team.findFirst.mockResolvedValue({ accessMode: 'open' })
    const result = await findLinearPrivacyWidening('ten_1', null, refs, [row('SEC') as never])
    expect(result).toEqual(["Linear Team 'SEC' is private but the matching 876 Team is open."])
  })

  it('allows a private Team that maps to a private Team and a Project nobody else can reach', async () => {
    db.prisma.team.findFirst.mockResolvedValue({ accessMode: 'private' })
    db.prisma.project.findMany.mockResolvedValue([
      { id: 'p1', name: 'Alpha', teams: [{ team: { key: 'SEC', accessMode: 'private' } }] },
    ])
    expect(await findLinearPrivacyWidening('ten_1', null, refs, [row('SEC') as never])).toEqual([])
  })

  it('blocks a Project that is shared with a non-private Team', async () => {
    db.prisma.team.findFirst.mockResolvedValue({ accessMode: 'private' })
    db.prisma.project.findMany.mockResolvedValue([
      { id: 'p1', name: 'Alpha', teams: [{ team: { key: 'ENG', accessMode: 'open' } }] },
    ])
    const result = await findLinearPrivacyWidening('ten_1', 'p1', refs, [row('SEC') as never])
    expect(result).toHaveLength(1)
    expect(result[0]).toContain("Project 'Alpha' is shared with Team 'ENG'")
    expect(db.prisma.project.findMany.mock.calls[0]![0].where.OR).toEqual([{ id: 'p1' }])
  })

  it('ignores public Linear Teams, private Teams without issues and Teams with no 876 match', async () => {
    expect(await findLinearPrivacyWidening('ten_1', null, refs, [row('ENG') as never])).toEqual([])
    expect(await findLinearPrivacyWidening('ten_1', null, refs, [])).toEqual([])
    db.prisma.team.findFirst.mockResolvedValue(null)
    expect(await findLinearPrivacyWidening('ten_1', null, refs, [row('SEC') as never])).toEqual([])
  })
})
