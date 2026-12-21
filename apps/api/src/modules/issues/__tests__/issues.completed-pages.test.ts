import { beforeEach, describe, expect, it, vi } from 'vitest'
const db = vi.hoisted(() => ({ findFirst: vi.fn(), findMany: vi.fn() }))
vi.mock('../../../db/index.js', () => ({ prisma: { issue: db } }))
import { list } from '../issues.repository.js'

beforeEach(() => {
  vi.resetAllMocks()
  db.findMany.mockResolvedValue([])
})

describe('Closed issue list keyset paging', () => {
  it('orders the first page and resolves a later anchor only inside the same tenant and read scope', async () => {
    const opts = {
      includeDeleted: false,
      order: 'completed' as const,
      limit: 2,
      readableProjectIds: ['project_1'],
      allowUnassignedWorkspace: false,
    }
    await list('tenant_1', opts)
    expect(db.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        take: 3,
        orderBy: [
          { completedAt: { sort: 'desc', nulls: 'last' } },
          { id: 'desc' },
        ],
      })
    )
    db.findFirst.mockResolvedValue({ id: 'issue_2', completedAt: 20n })
    await list('tenant_1', { ...opts, startingAfter: 'issue_2' })
    expect(db.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            expect.objectContaining({
              tenantId: 'tenant_1',
              AND: [{ projectId: { in: ['project_1'] } }],
            }),
            { id: 'issue_2' },
          ],
        },
      })
    )
    expect(db.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            expect.objectContaining({ tenantId: 'tenant_1' }),
            {
              OR: [
                { completedAt: { lt: 20n } },
                { completedAt: 20n, id: { lt: 'issue_2' } },
                { completedAt: null },
              ],
            },
          ],
        },
      })
    )
  })

  it('does not page from an unreadable anchor', async () => {
    db.findFirst.mockResolvedValue(null)
    await expect(
      list('tenant_1', {
        includeDeleted: false,
        order: 'completed',
        limit: 2,
        startingAfter: 'hidden',
      })
    ).resolves.toEqual([])
    expect(db.findMany).not.toHaveBeenCalled()
  })

  it('queries backward from a null date and returns results in display order', async () => {
    db.findFirst.mockResolvedValue({ id: 'old', completedAt: null })
    db.findMany.mockResolvedValue([{ id: 'near' }, { id: 'far' }])
    const rows = await list('tenant_1', {
      includeDeleted: false,
      order: 'completed',
      limit: 2,
      endingBefore: 'old',
    })
    expect(db.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            expect.objectContaining({ tenantId: 'tenant_1' }),
            {
              OR: [
                { completedAt: { not: null } },
                { completedAt: null, id: { gt: 'old' } },
              ],
            },
          ],
        },
        orderBy: [
          { completedAt: { sort: 'asc', nulls: 'first' } },
          { id: 'asc' },
        ],
        take: 3,
      })
    )
    expect(rows.map((row) => row.id)).toEqual(['far', 'near'])
  })
})
