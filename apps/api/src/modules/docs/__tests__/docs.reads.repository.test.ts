import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma } = vi.hoisted(() => {
  const prisma = {
    docsPage: { findMany: vi.fn(), findFirst: vi.fn() },
    docsSection: { findMany: vi.fn() },
    docsRevision: { findMany: vi.fn() },
    docsAlias: { findMany: vi.fn() },
    docsSearchDocument: { findMany: vi.fn() },
    softwareBindingLink: { findMany: vi.fn() },
  }
  return { prisma }
})

vi.mock('../../../db/index.js', () => ({ prisma }))

const repository = await import('../docs.reads.repository.js')

const PAGE_HIT = {
  id: 'dpg_1',
  key: 'live/overview',
  title: 'Live overview',
  summary: null,
}
const READER_WHERE = {
  visibility: 'internal',
  lifecycle: { not: 'archived' },
  archivedAt: null,
  OR: [
    { unitStatus: 'stub', unitKey: { not: null } },
    {
      publishedRevisionId: { not: null },
      OR: [
        { entityId: null },
        {
          entity: {
            docDepth: { in: ['outline', 'documented'] },
            reviewState: 'accepted',
          },
        },
      ],
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  prisma.docsPage.findMany.mockResolvedValue([])
  prisma.docsPage.findFirst.mockResolvedValue(null)
  prisma.docsSection.findMany.mockResolvedValue([])
  prisma.docsRevision.findMany.mockResolvedValue([])
  prisma.docsAlias.findMany.mockResolvedValue([])
  prisma.docsSearchDocument.findMany.mockResolvedValue([])
  prisma.softwareBindingLink.findMany.mockResolvedValue([])
})

describe('listReaderPages', () => {
  it('scopes published, live pages to the tenant project and selects archivedAt', async () => {
    prisma.docsPage.findMany.mockResolvedValue([PAGE_HIT])
    const rows = await repository.listReaderPages('ten_1', 'prj_1')
    expect(rows).toEqual([PAGE_HIT])
    expect(prisma.docsPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'ten_1',
          projectId: 'prj_1',
          AND: [READER_WHERE, {}],
        },
        select: expect.objectContaining({
          archivedAt: true,
        }),
      })
    )
  })
  it('caller filters can only narrow, never overwrite the reader gate', async () => {
    prisma.docsPage.findMany.mockResolvedValue([])
    await repository.listReaderPages('ten_1', 'prj_1', {
      lifecycle: 'draft',
      tenantId: 'ten_other',
      projectId: 'prj_other',
      publishedRevisionId: null,
      NOT: { publishedRevisionId: { not: null } },
    })
    expect(prisma.docsPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'ten_1',
          projectId: 'prj_1',
          // The mandatory reader gate stays first in the AND; any publication,
          // lifecycle, completeness or tenant override inside the caller
          // filter only intersects with it. Prisma AND composition cannot
          // widen past the gate, so draft, archived, unpublished and
          // cross-tenant rows stay invisible to readers.
          AND: [
            READER_WHERE,
            {
              lifecycle: 'draft',
              tenantId: 'ten_other',
              projectId: 'prj_other',
              publishedRevisionId: null,
              NOT: { publishedRevisionId: { not: null } },
            },
          ],
        },
      })
    )
  })
})

describe('getPageWithSections', () => {
  it('scopes pending detail to live internal pages with an awaiting-approval revision', async () => {
    expect(
      await repository.getPendingPageWithSections('ten_1', 'prj_1', 'dpg_1')
    ).toBeNull()
    expect(prisma.docsPage.findFirst).toHaveBeenCalledExactlyOnceWith({
      where: {
        id: 'dpg_1',
        tenantId: 'ten_1',
        projectId: 'prj_1',
        visibility: 'internal',
        lifecycle: { not: 'archived' },
        archivedAt: null,
        revisions: { some: { state: 'draft', awaitingApproval: true } },
      },
      include: {
        entity: { select: { docDepth: true } },
        sections: { include: { generatedSource: true } },
        revisions: {
          where: { state: 'draft', awaitingApproval: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { sections: { orderBy: { order: 'asc' } } },
        },
      },
    })
  })
  it('requires a published page', async () => {
    prisma.docsPage.findFirst.mockResolvedValue({ ...PAGE_HIT, sections: [] })
    await repository.getPageWithSections('ten_1', 'prj_1', 'dpg_1')
    expect(prisma.docsPage.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'dpg_1',
          tenantId: 'ten_1',
          projectId: 'prj_1',
          ...READER_WHERE,
        },
      })
    )
  })
})

describe('listPageRevisions', () => {
  it('keeps revision history behind the published internal reader gate', async () => {
    prisma.docsRevision.findMany.mockResolvedValue([{ id: 'drv_1' }])
    await repository.listPageRevisions('ten_1', 'prj_1', 'dpg_1', 25)
    const call = prisma.docsRevision.findMany.mock.calls[0]?.[0] as {
      where: Record<string, unknown>
    }
    expect(call.where).toMatchObject({
      tenantId: 'ten_1',
      projectId: 'prj_1',
      pageId: 'dpg_1',
      state: { not: 'discarded' },
      page: READER_WHERE,
    })
  })
})

describe('searchDocs', () => {
  it('searches published pages and sections only', async () => {
    prisma.docsPage.findMany.mockResolvedValue([PAGE_HIT])
    prisma.docsSection.findMany.mockResolvedValue([])
    const result = await repository.searchDocs('ten_1', 'prj_1', 'live')
    expect(result.pages).toEqual([PAGE_HIT])
    expect(result.sections).toEqual([])
    expect(prisma.docsPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: [
            READER_WHERE,
            {
              OR: [
                { title: { contains: 'live', mode: 'insensitive' } },
                { summary: { contains: 'live', mode: 'insensitive' } },
              ],
            },
          ],
        }),
      })
    )
    expect(prisma.docsSection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          page: READER_WHERE,
        }),
      })
    )
  })

  it('resolves alias matches to their published pages', async () => {
    prisma.docsAlias.findMany.mockResolvedValue([
      { alias: 'ship-it', page: PAGE_HIT },
    ])
    const result = await repository.searchDocs('ten_1', 'prj_1', 'ship-it')
    expect(result.aliasPages).toEqual([PAGE_HIT])
    expect(prisma.docsAlias.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'ten_1',
          projectId: 'prj_1',
          alias: { contains: 'ship-it', mode: 'insensitive' },
          page: READER_WHERE,
        },
      })
    )
  })

  it('matches entity names through the page relation', async () => {
    prisma.docsPage.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([PAGE_HIT])
    const result = await repository.searchDocs('ten_1', 'prj_1', 'presence')
    expect(result.entityPages).toEqual([PAGE_HIT])
    const entityCall = prisma.docsPage.findMany.mock.calls[1]?.[0]
    expect(entityCall).toMatchObject({
      where: {
        tenantId: 'ten_1',
        projectId: 'prj_1',
        AND: [
          READER_WHERE,
          { entity: { name: { contains: 'presence', mode: 'insensitive' } } },
        ],
      },
    })
  })

  it('matches source binding labels through linked entities', async () => {
    prisma.softwareBindingLink.findMany.mockResolvedValue([
      { ownerId: 'swent_1' },
    ])
    prisma.docsPage.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([PAGE_HIT])
    const result = await repository.searchDocs('ten_1', 'prj_1', 'tracker')
    expect(result.sourcePages).toEqual([PAGE_HIT])
    expect(prisma.softwareBindingLink.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'ten_1',
          projectId: 'prj_1',
          ownerType: 'software-entity',
          label: { contains: 'tracker', mode: 'insensitive' },
        },
      })
    )
    const sourceCall = prisma.docsPage.findMany.mock.calls[2]?.[0]
    expect(sourceCall).toMatchObject({
      where: {
        tenantId: 'ten_1',
        projectId: 'prj_1',
        AND: [READER_WHERE, { entityId: { in: ['swent_1'] } }],
      },
    })
  })

  it('skips the entity-page lookup when no binding labels match', async () => {
    await repository.searchDocs('ten_1', 'prj_1', 'tracker')
    expect(prisma.softwareBindingLink.findMany).toHaveBeenCalledTimes(1)
    expect(prisma.docsPage.findMany).toHaveBeenCalledTimes(2)
  })

  it('dedupes pages across match sources in rank order', async () => {
    const other = { ...PAGE_HIT, id: 'dpg_2', key: 'live/other' }
    prisma.docsPage.findMany
      .mockResolvedValueOnce([PAGE_HIT])
      .mockResolvedValueOnce([PAGE_HIT])
    prisma.docsAlias.findMany.mockResolvedValue([
      { alias: 'live', page: PAGE_HIT },
      { alias: 'other', page: other },
    ])
    const result = await repository.searchDocs('ten_1', 'prj_1', 'live')
    expect(result.pages).toEqual([PAGE_HIT])
    expect(result.aliasPages).toEqual([other])
    expect(result.entityPages).toEqual([])
    expect(result.sourcePages).toEqual([])
  })
})
