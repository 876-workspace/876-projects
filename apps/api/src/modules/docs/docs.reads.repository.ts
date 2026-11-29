import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { countUnitReadiness } from './docs.readiness.repository.js'

/**
 * Reader queries use published state. Pending approval detail has a separate
 * query, called only after verified maintainer authorization in the service.
 */
const NAV_SELECT = {
  id: true,
  key: true,
  title: true,
  summary: true,
  mode: true,
  lifecycle: true,
  entityId: true,
  unitKind: true,
  unitKey: true,
  unitStatus: true,
  parentPageId: true,
  navigationOrder: true,
  archivedAt: true,
  entity: { select: { docDepth: true } },
} as const

const LIVE_PAGE = { lifecycle: { not: 'archived' }, archivedAt: null } as const
const PUBLISHED_PAGE = { publishedRevisionId: { not: null } } as const
// the docs.init workflow stub pages have no revision and sit on a proposed stub entity; they
// stay listed and openable so readers see what is mapped but not yet written.
export const STUB_UNIT_PAGE = {
  unitStatus: 'stub',
  unitKey: { not: null },
} as const
export const READER_PAGE_INCLUDING_ARCHIVED = {
  // The Projects reader is an internal project surface. Customer-visible
  // content belongs to the separately permissioned customer portal and must
  // never flow through these project-member reads.
  visibility: 'internal',
  OR: [
    STUB_UNIT_PAGE,
    {
      ...PUBLISHED_PAGE,
      OR: [
        { entityId: null },
        {
          entity: {
            docDepth: { in: ['outline', 'documented'] },
          },
        },
      ],
    },
  ],
} satisfies Prisma.DocsPageWhereInput
export const READER_PAGE = {
  visibility: 'internal',
  ...LIVE_PAGE,
  OR: READER_PAGE_INCLUDING_ARCHIVED.OR,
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
      AND: [
        READER_PAGE,
        { NOT: STUB_UNIT_PAGE },
        {
          OR: [
            ...(entityIds.length ? [{ entityId: { in: entityIds } }] : []),
            ...terms.flatMap((term) => [
              { title: { contains: term, mode: 'insensitive' as const } },
              { summary: { contains: term, mode: 'insensitive' as const } },
              {
                aliases: {
                  some: {
                    alias: { contains: term, mode: 'insensitive' as const },
                  },
                },
              },
            ]),
          ],
        },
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
  limit = 500,
  options: { includeArchived?: boolean } = {}
) {
  const gate = options.includeArchived
    ? READER_PAGE_INCLUDING_ARCHIVED
    : READER_PAGE
  return prisma.docsPage.findMany({
    where: { AND: [gate, filter], tenantId, projectId },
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

export function getPendingPageWithSections(
  tenantId: string,
  projectId: string,
  pageId: string
) {
  const pending = { state: 'draft', awaitingApproval: true }
  return prisma.docsPage.findFirst({
    where: {
      id: pageId,
      tenantId,
      projectId,
      visibility: 'internal',
      ...LIVE_PAGE,
      revisions: { some: pending },
    },
    include: {
      entity: { select: { docDepth: true } },
      sections: { include: { generatedSource: true } },
      revisions: {
        where: pending,
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: { sections: { orderBy: { order: 'asc' } } },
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
      publishedByMembershipId: true,
      publishedAt: true,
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
export function listEntityDocs(
  tenantId: string,
  projectId: string,
  entityId: string,
  docPageId: string | null
) {
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      lifecycle: 'active',
      archivedAt: null,
      OR: [{ entityId }, ...(docPageId ? [{ id: docPageId }] : [])],
    },
    select: { id: true, key: true, title: true },
    orderBy: [{ title: 'asc' }, { id: 'asc' }],
    take: 25,
  })
}

export function listPageTitles(
  tenantId: string,
  projectId: string,
  ids: string[]
) {
  return prisma.docsPage.findMany({
    where: { tenantId, projectId, id: { in: ids } },
    select: { id: true, title: true },
  })
}

export function listPageProjects(tenantId: string, ids: string[]) {
  if (ids.length === 0) return []
  return prisma.docsPage.findMany({
    where: { tenantId, id: { in: ids } },
    select: { id: true, projectId: true },
  })
}

export function listEntityPageSummaries(
  tenantId: string,
  projectId: string,
  entityId: string,
  take: number
) {
  return prisma.docsPage.findMany({
    where: { tenantId, projectId, entityId, archivedAt: null },
    select: { id: true, title: true, unitKey: true },
    orderBy: { id: 'asc' },
    take,
  })
}

export function listSystemMapUnitPages(
  tenantId: string,
  unitKind: 'overview' | 'workflow',
  entityIds: string[],
  take: number
) {
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      unitKind,
      entityId: { in: entityIds },
      archivedAt: null,
    },
    select: {
      entityId: true,
      projectId: true,
      unitStatus: true,
      sections: { where: { key: 'fields' }, select: { bodyMarkdown: true } },
    },
    orderBy: { id: 'asc' },
    take,
  })
}

function projectUnitPageScope(tenantId: string, projectId: string) {
  return {
    tenantId,
    projectId,
    lifecycle: 'active',
    archivedAt: null,
    unitKind: { not: null },
  }
}

export function countProjectUnitPagesByStatus(
  tenantId: string,
  projectId: string
) {
  return countUnitReadiness(tenantId, [projectId])
}

export function listProjectUnitPages(
  tenantId: string,
  projectId: string,
  take: number
) {
  return prisma.docsPage.findMany({
    where: projectUnitPageScope(tenantId, projectId),
    include: {
      entity: { select: { id: true, key: true, name: true } },
      _count: {
        select: {
          revisions: { where: { state: 'draft', awaitingApproval: true } },
        },
      },
      links: {
        select: { targetType: true, targetId: true, relation: true },
      },
      sections: {
        select: { key: true, title: true, bodyMarkdown: true },
      },
      revisions: {
        where: { state: { not: 'discarded' } },
        orderBy: { createdAt: 'desc' },
        take: 2,
        select: {
          id: true,
          state: true,
          runId: true,
          executionId: true,
          publicationEvidence: true,
          sections: {
            select: { key: true, title: true, bodyMarkdown: true },
          },
        },
      },
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take,
  })
}

export function findPageProvenanceSource(
  tenantId: string,
  projectId: string,
  pageId: string
) {
  return prisma.docsPage.findFirst({
    where: { id: pageId, tenantId, projectId },
    include: {
      entity: { select: { id: true, key: true, name: true } },
      links: { select: { targetType: true, targetId: true } },
      revisions: {
        where: { state: { not: 'discarded' } },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { runId: true, executionId: true },
      },
    },
  })
}

/** Pages linked to one target (for example an Issue), newest links first. */
export function listPageLinksForTarget(
  tenantId: string,
  projectId: string,
  target: { targetType: string; targetId: string },
  take: number
) {
  return prisma.docsPageLink.findMany({
    where: { tenantId, projectId, ...target },
    include: { page: { select: { id: true, key: true, title: true } } },
    take,
  })
}

export function findPageSummary(tenantId: string, pageId: string) {
  return prisma.docsPage.findFirst({
    where: { id: pageId, tenantId },
    select: { id: true, projectId: true, title: true, lifecycle: true },
  })
}

export function listReadableDecisionPages(tenantId: string, projectId: string, ids: string[]) {
  return prisma.docsPage.findMany({
    where: { tenantId, projectId, ...READER_PAGE, id: { in: ids } },
    select: { id: true, key: true, title: true, unitStatus: true },
    orderBy: [{ title: 'asc' }, { id: 'asc' }],
  })
}

export async function markDecisionPagesStale(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectId: string,
  refs: readonly { targetId: string; targetBlockId: string }[],
  updatedAt: bigint
) {
  if (refs.length === 0) return
  await tx.docsPage.updateMany({
    where: {
      tenantId,
      projectId,
      id: { in: refs.map((ref) => ref.targetId) },
      publishedRevisionId: { not: null },
      archivedAt: null,
    },
    data: { unitStatus: 'stale', updatedAt },
  })
  await tx.docsSection.updateMany({
    where: {
      tenantId,
      projectId,
      OR: refs.map((ref) => ({
        pageId: ref.targetId,
        ...(ref.targetBlockId ? { key: ref.targetBlockId } : {}),
      })),
    },
    data: { possiblyStale: true },
  })
}

export async function markSectionsPossiblyStale(
  tenantId: string,
  pageId: string,
  sectionKey: string | null
): Promise<number> {
  const result = await prisma.docsSection.updateMany({
    where: { tenantId, pageId, ...(sectionKey ? { key: sectionKey } : {}) },
    data: { possiblyStale: true },
  })
  return result.count
}
