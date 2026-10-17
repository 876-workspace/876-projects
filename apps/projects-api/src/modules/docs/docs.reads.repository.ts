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

export async function listNavPages(tenantId: string, projectId: string) {
  return prisma.docsPage.findMany({
    where: { tenantId, projectId, lifecycle: { not: 'archived' } },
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
    where: { id: pageId, tenantId, projectId },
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

/**
 * Project-scoped Docs search over published rows. Title matches rank
 * above section matches; one row per page-section hit, capped.
 */
export async function searchDocs(
  tenantId: string,
  projectId: string,
  query: string
) {
  const pages = await prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      lifecycle: { not: 'archived' },
      OR: [
        { title: { contains: query, mode: 'insensitive' } },
        { summary: { contains: query, mode: 'insensitive' } },
      ],
    },
    select: { id: true, key: true, title: true, summary: true },
    orderBy: { key: 'asc' },
    take: 25,
  })
  const sections = await prisma.docsSection.findMany({
    where: {
      tenantId,
      projectId,
      page: { lifecycle: { not: 'archived' } },
      OR: [
        { title: { contains: query, mode: 'insensitive' } },
        { bodyMarkdown: { contains: query, mode: 'insensitive' } },
      ],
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
  return { pages, sections }
}
