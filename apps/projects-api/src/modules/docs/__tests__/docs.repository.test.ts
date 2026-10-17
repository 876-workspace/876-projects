import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma } = vi.hoisted(() => ({
  prisma: {
    docsPage: { findMany: vi.fn(), findFirst: vi.fn() },
    docsAlias: { findFirst: vi.fn() },
    docsPageLink: { findMany: vi.fn() },
  },
}))

vi.mock('../../../db/index.js', () => ({ prisma }))

const repository = await import('../docs.repository.js')

const PAGE = {
  id: 'ddoc_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  key: 'my-page',
  title: 'My Page',
  planKind: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  prisma.docsPage.findMany.mockResolvedValue([])
  prisma.docsPageLink.findMany.mockResolvedValue([])
})

describe('Docs list ordering', () => {
  it('breaks page-list updatedAt ties on the Docs page id', async () => {
    await repository.listPages('ten_1', 'prj_1', { limit: 10 })
    expect(prisma.docsPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      })
    )
  })

  it('breaks plan-list updatedAt ties on the Docs page id', async () => {
    await repository.listPlans('ten_1', 'prj_1', { limit: 10 })
    expect(prisma.docsPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      })
    )
  })

  it('orders associations by creation order', async () => {
    await repository.readAssociations(PAGE as never)
    expect(prisma.docsPageLink.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      })
    )
  })
})
