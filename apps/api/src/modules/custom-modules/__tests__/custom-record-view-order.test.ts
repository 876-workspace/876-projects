import { beforeEach, describe, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ find: vi.fn(), list: vi.fn() }))
vi.mock('../../../db/index.js', () => ({
  prisma: { customModuleRecord: { findFirst: mock.find, findMany: mock.list } },
}))

import { listRecords } from '../custom-modules.repository.js'
import { listRecordsQuerySchema } from '../custom-modules.schemas.js'

beforeEach(() => {
  vi.resetAllMocks()
  mock.find.mockResolvedValue({ id: 'cursor' })
  mock.list.mockResolvedValue([])
})

describe('Custom record collection order and pagination', () => {
  it('canonicalizes supported order and rejects incompatible cursor parameters', () => {
    expect(listRecordsQuerySchema.parse({ sort: 'title' })).toEqual({
      sort: 'title',
    })
    expect(listRecordsQuerySchema.safeParse({ sort: 'id; drop' }).success).toBe(
      false
    )
    expect(
      listRecordsQuerySchema.safeParse({
        startingAfter: 'a',
        endingBefore: 'b',
      }).success
    ).toBe(false)
  })
  it('orders before reading a page and uses a stable tiebreaker for tied values', async () => {
    await listRecords('tenant', {
      moduleId: 'module',
      limit: 25,
      sort: 'title',
      endingBefore: 'cursor',
      projectId: 'prj',
      status: 'open',
    })
    expect(mock.find).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        moduleId: 'module',
        deletedAt: null,
        projectId: 'prj',
        statusKey: 'open',
        id: 'cursor',
      },
      select: { id: true },
    })
    expect(mock.list).toHaveBeenCalledWith(
      expect.objectContaining({
        take: -26,
        cursor: { id: 'cursor' },
        orderBy: [{ title: 'asc' }, { id: 'desc' }],
      })
    )
  })
  it('does not query a page from a cursor outside its tenant, Project, module and filter', async () => {
    mock.find.mockResolvedValueOnce(null)
    expect(
      await listRecords('tenant', {
        moduleId: 'module',
        limit: 25,
        startingAfter: 'hidden',
      })
    ).toEqual([])
    expect(mock.list).not.toHaveBeenCalled()
  })
})
