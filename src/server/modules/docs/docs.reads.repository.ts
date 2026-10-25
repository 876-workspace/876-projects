import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'

/**
 * M16 Docs-native reads for the desktop experience. Published state only:
 * live page/section rows; drafts surface exclusively through the reviewer
 * view (`getReviewDraft` in `./docs.revisions`).
 */
const NAV_SELECT = {
  id: true,
  key: true,
  title: true,
  summary: true,
  mode: true,
  lifecycle: true,
  entityId: true,
  parentPageId: true,
  navigationOrder: true,
  entity: { select: { docDepth: true } },
} as const

const LIVE_PAGE = { lifecycle: { not: 'archived' } } as const
const PUBLISHED_PAGE = { publishedRevisionId: { not: null } } as const
const READER_PAGE = {
  // The Projects reader is an internal project surface. Customer-visible
  // content belongs to the separately permissioned customer portal and must
  // never flow through these project-member reads.
  visibility: 'internal',
  ...LIVE_PAGE,
  ...PUBLISHED_PAGE,
  AND: [
    {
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
} satisfies Prisma.DocsPageWhereInput

export function relevantPageIds(
  tenantId: string,
  projectId: string,
  terms: string[],
  entityIds: string[]
) {
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      ...READER_PAGE,
      OR: [
        ...(entityIds.length ? [{ entityId: { in: entityIds } }] : []),
        ...terms.flatMap((term) => [
          { title: { contains: term, mode: 'insensitive' as const } },
          { summary: { contains: term, mode: 'insensitive' as const } },
          {
            aliases: {
              some: { alias: { contains: term, mode: 'insensitive' as const } },
            },
          },
        ]),
      ],
    },
    select: { id: true },
    orderBy: { updatedAt: 'desc' },
    take: 8,
  })
}

export async function listReaderPages(
  tenantId: string,
  projectId: string,
  filter: Prisma.DocsPageWhereInput = {},
  limit = 500
) {
  return prisma.docsPage.findMany({
    where: { AND: [READER_PAGE, filter], tenantId, projectId },
    select: NAV_SELECT,
    orderBy: [{ navigationOrder: 'asc' }, { key: 'asc' }],
    take: Math.min(Math.max(limit, 1), 500),
  })
}

export async function getPageWithSections(
  tenantId: string,
  projectId: string,
  pageId: string
) {
  return prisma.docsPage.findFirst({
    where: { id: pageId, tenantId, projectId, ...READER_PAGE },
    include: {
      entity: { select: { docDepth: true } },
      sections: {
        where: { visibility: 'internal' },
        orderBy: { order: 'asc' },
        include: { generatedSource: true },
      },
    },
  })
}

export async function listPageRevisions(
  tenantId: string,
  projectId: string,
  pageId: string,
  limit: number
) {
  return prisma.docsRevision.findMany({
    where: {
      tenantId,
      projectId,
      pageId,
      state: { not: 'discarded' },
      // Revisions contain draft metadata and bodies in their section snapshots.
      // Keep history behind the same published/internal page boundary as the reader.
      page: READER_PAGE,
    },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 100),
  })
}

export function publishedRevision(
  tenantId: string,
  projectId: string,
  revisionId: string
) {
  return prisma.docsRevision.findFirst({
    where: { id: revisionId, tenantId, projectId, state: 'published' },
    select: {
      publicationBoundary: true,
      publicationEvidence: true,
      publicationRevision: true,
      mergeRevision: true,
    },
  })
}

const PAGE_HIT_SELECT = {
  id: true,
  key: true,
  title: true,
  summary: true,
} as const

type PageHit = {
  id: string
  key: string
  title: string
  summary: string | null
}

/**
 * Project-scoped Docs search over published rows. Title/summary matches
 * rank first, then alias, entity-name and source-label matches, then
 * section matches; one row per page hit, each group capped.
 */
export async function searchDocs(
  tenantId: string,
  projectId: string,
  query: string
) {
  const contains = { contains: query, mode: 'insensitive' } as const
  const pages = await listReaderPages(
    tenantId,
    projectId,
    {
      OR: [{ title: contains }, { summary: contains }],
    },
    25
  )
  const indexed = await prisma.docsSearchDocument.findMany({
    where: {
      tenantId,
      projectId,
      body: contains,
      page: READER_PAGE,
      sectionId: { not: null },
    },
    select: { sectionId: true },
    take: 25,
  })
  const sections = await prisma.docsSection.findMany({
    where: {
      tenantId,
      projectId,
      page: READER_PAGE,
      visibility: 'internal',
      OR: [
        { title: contains },
        { bodyMarkdown: contains },
        {
          id: {
            in: indexed.flatMap((hit) =>
              hit.sectionId ? [hit.sectionId] : []
            ),
          },
        },
      ],
    },
    select: {
      id: true,
      key: true,
      title: true,
      page: { select: PAGE_HIT_SELECT },
    },
    orderBy: { key: 'asc' },
    take: 25,
  })
  const aliases = await prisma.docsAlias.findMany({
    where: {
      tenantId,
      projectId,
      alias: contains,
      page: READER_PAGE,
    },
    include: { page: { select: PAGE_HIT_SELECT } },
    orderBy: { alias: 'asc' },
    take: 25,
  })
  const entityPages = await listReaderPages(
    tenantId,
    projectId,
    {
      entity: { name: contains },
    },
    25
  )
  const bindingLinks = await prisma.softwareBindingLink.findMany({
    where: {
      tenantId,
      projectId,
      ownerType: 'software-entity',
      label: contains,
    },
    select: { ownerId: true },
    take: 25,
  })
  const ownerIds = [...new Set(bindingLinks.map((link) => link.ownerId))]
  const sourcePages =
    ownerIds.length === 0
      ? []
      : await listReaderPages(
          tenantId,
          projectId,
          {
            entityId: { in: ownerIds },
          },
          25
        )
  // Dedupe in rank order: a page matching an earlier source keeps its
  // earlier slot and never repeats in a later group.
  const seen = new Set(pages.map((page) => page.id))
  const fresh = (hits: PageHit[]) =>
    hits.filter((hit) => {
      if (seen.has(hit.id)) return false
      seen.add(hit.id)
      return true
    })
  return {
    pages,
    aliasPages: fresh(aliases.map((row) => row.page)),
    entityPages: fresh(entityPages),
    sourcePages: fresh(sourcePages),
    sections,
  }
}
