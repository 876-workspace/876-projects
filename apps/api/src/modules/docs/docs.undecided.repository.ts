import { prisma } from '../../db/index.js'

/** Bounded reads for the "Undecided" view. Nothing here writes. */

const MAX_PAGES = 500
const MAX_REPORTS = 200
const MAX_DECISIONS = 500

/** Active unit pages with their structured fields, newest first. */
export function listUnitPagesWithFields(tenantId: string, projectId: string) {
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      lifecycle: 'active',
      archivedAt: null,
      unitKey: { not: null },
      unitKind: { not: null },
    },
    select: {
      id: true,
      key: true,
      unitKey: true,
      unitKind: true,
      title: true,
      entityId: true,
      sourceReferences: true,
      updatedAt: true,
      sections: { where: { key: 'fields' }, select: { bodyMarkdown: true } },
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: MAX_PAGES,
  })
}

/** Final documentation reports of the Project's Runs, newest first. */
export function listDocumentationReports(tenantId: string, projectId: string) {
  return prisma.executionReport.findMany({
    where: {
      tenantId,
      kind: 'documentation',
      status: 'final',
      execution: { run: { projectId } },
    },
    select: {
      id: true,
      bodyMarkdown: true,
      finalizedAt: true,
      execution: { select: { runId: true } },
    },
    orderBy: [{ finalizedAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
    take: MAX_REPORTS,
  })
}

/** Decisions of the Project that were proposed from an Undecided item. */
export function listDecisionsFromItems(
  tenantId: string,
  projectId: string,
  sourceRefs: string[]
) {
  if (sourceRefs.length === 0) return Promise.resolve([])
  return prisma.decision.findMany({
    where: { tenantId, projectId, sourceRef: { in: sourceRefs } },
    select: { id: true, sourceRef: true, status: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: MAX_DECISIONS,
  })
}

/** The Run that last published a revision of each page, by page id. */
export async function listLastPublishingRuns(
  tenantId: string,
  projectId: string,
  pageIds: string[]
) {
  const runs = new Map<string, string>()
  if (pageIds.length === 0) return runs
  const rows = await prisma.docsRevision.findMany({
    where: {
      tenantId,
      projectId,
      pageId: { in: pageIds },
      state: 'published',
      runId: { not: null },
    },
    select: { pageId: true, runId: true },
    orderBy: [{ publishedAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
    take: MAX_PAGES * 4,
  })
  for (const row of rows)
    if (row.runId && !runs.has(row.pageId)) runs.set(row.pageId, row.runId)
  return runs
}
