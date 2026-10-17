import { prisma } from '../../db/index.js'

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
} as const

const LIVE_PAGE = { lifecycle: { not: 'archived' } } as const
const PUBLISHED_PAGE = { publishedRevisionId: { not: null } } as const

export async function listNavPages(tenantId: string, projectId: string) {
  return prisma.docsPage.findMany({
    where: { tenantId, projectId, ...LIVE_PAGE, ...PUBLISHED_PAGE },
    select: NAV_SELECT,
    orderBy: [{ navigationOrder: 'asc' }, { key: 'asc' }],
    take: 500,
  })
}

export async function getPageWithSections(
  tenantId: string,
  projectId: string,
  pageId: string
) {
  return prisma.docsPage.findFirst({
    where: { id: pageId, tenantId, projectId, ...PUBLISHED_PAGE },
    include: { sections: { orderBy: { order: 'asc' } } },
  })
}

export async function listPageRevisions(
  tenantId: string,
  projectId: string,
  pageId: string,
  limit: number
) {
  return prisma.docsRevision.findMany({
    where: { tenantId, projectId, pageId, state: { not: 'discarded' } },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 100),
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
  const pages = await prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      ...LIVE_PAGE,
      ...PUBLISHED_PAGE,
      OR: [{ title: contains }, { summary: contains }],
    },
    select: PAGE_HIT_SELECT,
    orderBy: { key: 'asc' },
    take: 25,
  })
  const sections = await prisma.docsSection.findMany({
    where: {
      tenantId,
      projectId,
      page: { ...LIVE_PAGE, ...PUBLISHED_PAGE },
      OR: [{ title: contains }, { bodyMarkdown: contains }],
    },
    select: {
      id: true,
      key: true,
      title: true,
      page: { select: { id: true, key: true, title: true } },
    },
    orderBy: { key: 'asc' },
    take: 25,
  })
  const aliases = await prisma.docsAlias.findMany({
    where: {
      tenantId,
      projectId,
      alias: contains,
      page: { ...LIVE_PAGE, ...PUBLISHED_PAGE },
    },
    include: { page: { select: PAGE_HIT_SELECT } },
    orderBy: { alias: 'asc' },
    take: 25,
  })
  const entityPages = await prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      ...LIVE_PAGE,
      ...PUBLISHED_PAGE,
      entity: { name: contains },
    },
    select: PAGE_HIT_SELECT,
    orderBy: { key: 'asc' },
    take: 25,
  })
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
      : await prisma.docsPage.findMany({
          where: {
            tenantId,
            projectId,
            ...LIVE_PAGE,
            ...PUBLISHED_PAGE,
            entityId: { in: ownerIds },
          },
          select: PAGE_HIT_SELECT,
          orderBy: { key: 'asc' },
          take: 25,
        })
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
