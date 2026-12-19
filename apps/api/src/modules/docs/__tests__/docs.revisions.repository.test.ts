import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma, tx } = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    docsRevision: {
      findFirst: vi.fn(),
      findFirstOrThrow: vi.fn(),
      updateMany: vi.fn(),
    },
    docsRevisionSection: {
      findMany: vi.fn(),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    docsPage: { updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
    docsPageRelease: { create: vi.fn() },
    docsSearchDocument: { deleteMany: vi.fn(), create: vi.fn() },
    docsSection: { findMany: vi.fn(), update: vi.fn(), create: vi.fn() },
  }
  const prisma = {
    $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) =>
      callback(tx)
    ),
    docsRevision: { updateMany: vi.fn(), findFirst: vi.fn() },
  }
  return { prisma, tx }
})

vi.mock('../../../db/index.js', () => ({ prisma }))

const repository = await import('../docs.revisions.repository.js')

const DRAFT = {
  id: 'drv_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  pageId: 'dpg_1',
  state: 'draft',
  headRevision: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  tx.$queryRaw.mockResolvedValue([{ id: 'dpg_1' }])
  tx.docsPage.findUniqueOrThrow.mockResolvedValue({
    id: 'dpg_1',
    publishedRevisionId: 'drv_0',
    structureVersion: 1,
    visibility: 'internal',
  })
  tx.docsSection.findMany.mockResolvedValue([])
  tx.docsPage.updateMany.mockResolvedValue({ count: 1 })
  tx.docsRevisionSection.findMany.mockResolvedValue([])
  tx.docsRevision.findFirstOrThrow.mockImplementation(async () => ({
    ...DRAFT,
    state: 'published',
  }))
})

describe('publishRevision concurrency guard', () => {
  it('publishes approved content, records the maintainer and indexes only the published body', async () => {
    tx.docsRevision.findFirst.mockResolvedValue({
      ...DRAFT,
      awaitingApproval: true,
      baseStructureVersion: 1,
      publicationRevision: null,
      publicationEvidence: {
        boundary: 'workspace-observation',
        worktree: null,
      },
    })
    tx.docsRevision.updateMany.mockResolvedValue({ count: 1 })
    tx.docsRevisionSection.findMany.mockResolvedValue([
      {
        id: 'snapshot',
        revisionId: 'drv_1',
        sectionId: null,
        key: 'purpose',
        title: 'Purpose',
        order: 0,
        owner: 'authored',
        bodyMarkdown: 'Only approved readers see this body.',
        contentFormat: 'markdown',
        version: 1,
        baseVersion: 0,
        removed: false,
      },
    ])
    const result = await repository.publishRevision(
      'ten_1',
      'prj_1',
      'dpg_1',
      'drv_1',
      {
        mergeRevision: null,
        now: 2n,
        publishedBy: { membershipId: 'member', userId: 'user' },
      }
    )
    expect(result).not.toBeNull()
    expect(tx.docsRevision.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          state: 'published',
          awaitingApproval: false,
          publishedByMembershipId: 'member',
        }),
      })
    )
    expect(tx.docsSearchDocument.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        body: 'Only approved readers see this body.',
      }),
    })
    expect(tx.docsPage.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ publishedRevisionId: 'drv_1' }),
      })
    )
  })
  it('never promotes an approval draft through an agent or merge publication', async () => {
    tx.docsRevision.findFirst.mockResolvedValue({
      ...DRAFT,
      awaitingApproval: true,
    })
    expect(
      await repository.publishRevision('ten_1', 'prj_1', 'dpg_1', 'drv_1', {
        mergeRevision: 'merged',
        now: 2n,
      })
    ).toBeNull()
    expect(tx.docsRevision.updateMany).not.toHaveBeenCalled()
    expect(tx.docsSearchDocument.create).not.toHaveBeenCalled()
  })
  it('rejects stale snapshots before mutating publication state', async () => {
    tx.docsRevision.findFirst.mockResolvedValue({ ...DRAFT })
    tx.docsRevisionSection.findMany.mockResolvedValue([
      {
        sectionId: 'sec_1',
        key: 'overview',
        version: 2,
        baseVersion: 1,
        baseBodyMarkdown: 'base',
        bodyMarkdown: 'draft',
        contentFormat: 'markdown',
      },
    ])
    tx.docsSection.findMany.mockResolvedValue([
      {
        id: 'sec_1',
        key: 'overview',
        version: 2,
        bodyMarkdown: 'live',
        contentFormat: 'markdown',
        owner: 'authored',
      },
    ])
    expect(
      await repository.publishRevision('ten_1', 'prj_1', 'dpg_1', 'drv_1', {
        mergeRevision: 'sha_merge',
        now: 2n,
      })
    ).toBeNull()
    expect(tx.docsRevision.updateMany).not.toHaveBeenCalled()
    expect(tx.docsPage.updateMany).not.toHaveBeenCalled()
  })
  it('promotes the draft and moves the page pointer on a clean win', async () => {
    tx.docsRevision.findFirst.mockResolvedValue({ ...DRAFT })
    tx.docsRevision.updateMany.mockResolvedValue({ count: 1 })

    const result = await repository.publishRevision(
      'ten_1',
      'prj_1',
      'dpg_1',
      'drv_1',
      { mergeRevision: 'sha_merge', now: 2n }
    )

    expect(result?.revision.state).toBe('published')
    expect(tx.docsRevision.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'drv_1', state: 'draft' }),
        data: expect.objectContaining({ state: 'published' }),
      })
    )
    expect(tx.docsPage.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'dpg_1', publishedRevisionId: 'drv_0' },
        data: expect.objectContaining({ publishedRevisionId: 'drv_1' }),
      })
    )
  })

  it('rolls back when the published pointer compare-and-swap fails', async () => {
    tx.docsRevision.findFirst.mockResolvedValue({ ...DRAFT })
    tx.docsRevision.updateMany.mockResolvedValue({ count: 1 })
    tx.docsPage.updateMany.mockResolvedValueOnce({ count: 0 })
    await expect(
      repository.publishRevision('ten_1', 'prj_1', 'dpg_1', 'drv_1', {
        mergeRevision: 'sha_merge',
        now: 2n,
      })
    ).rejects.toThrow(
      'Published Docs pointer changed while holding the page lock'
    )
    expect(tx.docsPageRelease.create).not.toHaveBeenCalled()
    expect(tx.docsSection.update).not.toHaveBeenCalled()
  })

  it('aborts without side effects when a concurrent winner takes the draft', async () => {
    tx.docsRevision.findFirst.mockResolvedValue({ ...DRAFT })
    tx.docsRevision.updateMany.mockResolvedValueOnce({ count: 0 })

    const result = await repository.publishRevision(
      'ten_1',
      'prj_1',
      'dpg_1',
      'drv_1',
      { mergeRevision: 'sha_merge', now: 2n }
    )

    expect(result).toBeNull()
    expect(tx.docsPage.updateMany).not.toHaveBeenCalled()
    expect(tx.docsSection.create).not.toHaveBeenCalled()
  })
})

describe('discardRevision concurrency guard', () => {
  it('discards an open draft', async () => {
    prisma.docsRevision.updateMany.mockResolvedValue({ count: 1 })
    prisma.docsRevision.findFirst.mockResolvedValue({
      ...DRAFT,
      state: 'discarded',
    })

    const result = await repository.discardRevision('ten_1', 'prj_1', 'drv_1')

    expect(result?.state).toBe('discarded')
    expect(prisma.docsRevision.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'drv_1',
          tenantId: 'ten_1',
          projectId: 'prj_1',
          state: 'draft',
        }),
        data: { state: 'discarded', awaitingApproval: false },
      })
    )
  })

  it('leaves a concurrently published revision untouched', async () => {
    prisma.docsRevision.updateMany.mockResolvedValue({ count: 0 })

    const result = await repository.discardRevision('ten_1', 'prj_1', 'drv_1')

    expect(result).toBeNull()
    expect(prisma.docsRevision.findFirst).not.toHaveBeenCalled()
  })
})
