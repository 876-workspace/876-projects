import type { DocumentLink } from '@876/projects/contracts'
import type {
  DocsPage,
  DocsRevision,
  DocsRevisionSection,
} from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  PLAN_BODY_SECTION_KEY,
  supersessionSessionId,
} from './docs.plans.repository.js'

/**
 * Docs-owned plan reads. Plans live in Docs tables with `planKind` set;
 * issue/run ownership comes from DocsPageLink rows.
 */

export type ResolvedDocsPage = {
  page: DocsPage
}

const LIVE_PAGE = { lifecycle: { not: 'archived' } } as const

export async function resolvePageRef(
  tenantId: string,
  projectId: string,
  ref: string
): Promise<ResolvedDocsPage | null> {
  const direct = await prisma.docsPage.findFirst({
    where: {
      tenantId,
      projectId,
      OR: [{ id: ref }, { key: ref }],
      ...LIVE_PAGE,
    },
  })
  if (direct) return { page: direct }
  const alias = await prisma.docsAlias.findFirst({
    where: { tenantId, projectId, alias: ref },
    include: { page: true },
  })
  if (
    !alias ||
    alias.page.projectId !== projectId ||
    alias.page.lifecycle === 'archived'
  ) {
    return null
  }
  return { page: alias.page }
}

export type ListDocsPagesOptions = {
  limit: number
  startingAfter?: string
  parentPageId?: string | null
  issueId?: string
  runId?: string
}

export async function listPages(
  tenantId: string,
  projectId: string,
  options: ListDocsPagesOptions
): Promise<DocsPage[]> {
  let parentDocsId: string | null | undefined
  if (options.parentPageId !== undefined) {
    if (options.parentPageId === null) {
      parentDocsId = null
    } else {
      const parent = await prisma.docsPage.findFirst({
        where: {
          tenantId,
          projectId,
          OR: [{ id: options.parentPageId }, { key: options.parentPageId }],
          ...LIVE_PAGE,
        },
      })
      if (!parent) return []
      parentDocsId = parent.id
    }
  }
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      ...LIVE_PAGE,
      planKind: { not: null },
      ...(parentDocsId !== undefined ? { parentPageId: parentDocsId } : {}),
      ...(options.issueId
        ? {
            links: {
              some: {
                tenantId,
                targetType: 'issue',
                targetId: options.issueId,
              },
            },
          }
        : {}),
      ...(options.runId
        ? {
            links: {
              some: {
                tenantId,
                targetType: 'run',
                targetId: options.runId,
              },
            },
          }
        : {}),
    },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
}

/**
 * Translate a raw-kind page filter to the folded planKind column. Raw 'plan'
 * spans the bare value plus every standalone metadata kind.
 */
function planKindPredicateForRawKind(kind: string | null) {
  if (kind === null) return { planKind: null }
  if (kind === 'plan')
    return {
      planKind: { in: ['plan', 'exploration', 'project', 'milestone-plan'] },
    }
  return { planKind: kind }
}

export async function listPagesByRun(
  tenantId: string,
  projectId: string,
  runId: string,
  kind?: string | null
): Promise<DocsPage[]> {
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      links: { some: { tenantId, targetType: 'run', targetId: runId } },
      ...LIVE_PAGE,
      ...(kind !== undefined ? planKindPredicateForRawKind(kind) : {}),
    },
    orderBy: { updatedAt: 'desc' },
  })
}

export async function listPagesByIssue(
  tenantId: string,
  projectId: string,
  issueId: string,
  kind?: string | null
): Promise<DocsPage[]> {
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      links: { some: { tenantId, targetType: 'issue', targetId: issueId } },
      ...LIVE_PAGE,
      ...(kind !== undefined ? planKindPredicateForRawKind(kind) : {}),
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
}

export type DocsRevisionWithSnapshot = {
  revision: DocsRevision
  snapshot: DocsRevisionSection | null
}

async function snapshotsFor(
  revisions: DocsRevision[]
): Promise<Map<string, DocsRevisionSection>> {
  if (revisions.length === 0) return new Map()
  const snapshots = await prisma.docsRevisionSection.findMany({
    where: {
      revisionId: { in: revisions.map((r) => r.id) },
      key: PLAN_BODY_SECTION_KEY,
    },
  })
  return new Map(snapshots.map((s) => [s.revisionId, s]))
}

export async function latestRevision(
  page: DocsPage
): Promise<DocsRevisionWithSnapshot | null> {
  if (page.publishedRevisionId) {
    const revision = await prisma.docsRevision.findFirst({
      where: { id: page.publishedRevisionId, pageId: page.id },
    })
    if (revision) {
      const snapshots = await snapshotsFor([revision])
      return { revision, snapshot: snapshots.get(revision.id) ?? null }
    }
  }
  const [top] = await prisma.docsRevisionSection.findMany({
    where: {
      key: PLAN_BODY_SECTION_KEY,
      revision: {
        pageId: page.id,
        state: { in: ['published', 'superseded'] },
      },
    },
    include: { revision: true },
    orderBy: { version: 'desc' },
    take: 1,
  })
  if (!top) return null
  return { revision: top.revision, snapshot: top }
}

export async function countRevisions(docsPageId: string): Promise<number> {
  return prisma.docsRevision.count({ where: { pageId: docsPageId } })
}

/**
 * Revision history, newest first. Snapshot versions are the chronological
 * plan sequence (1, 2, 3, ...).
 */
export async function listRevisions(
  docsPageId: string,
  options: { limit: number; startingAfter?: string }
): Promise<DocsRevisionWithSnapshot[]> {
  const sections = await prisma.docsRevisionSection.findMany({
    where: { key: PLAN_BODY_SECTION_KEY, revision: { pageId: docsPageId } },
    include: { revision: true },
    orderBy: { version: 'desc' },
  })
  let items = sections.map((s) => ({
    revision: s.revision,
    snapshot: s as DocsRevisionSection,
  }))
  if (options.startingAfter) {
    const index = items.findIndex(
      (item) => item.revision.id === options.startingAfter
    )
    items = index === -1 ? [] : items.slice(index + 1)
  }
  return items.slice(0, options.limit + 1)
}

export async function retrieveRevisionById(
  docsPageId: string,
  revisionId: string
): Promise<DocsRevisionWithSnapshot | null> {
  const revision = await prisma.docsRevision.findFirst({
    where: { pageId: docsPageId, id: revisionId },
  })
  if (!revision) return null
  const snapshots = await snapshotsFor([revision])
  return { revision, snapshot: snapshots.get(revision.id) ?? null }
}

/** Pinned plan revision body for change tours. Null when unresolved. */
export async function findPlanRevisionBody(
  tenantId: string,
  pageId: string,
  revisionId: string
): Promise<{ title: string; body: string } | null> {
  const entry = await retrieveRevisionById(pageId, revisionId)
  if (!entry || entry.revision.tenantId !== tenantId) return null
  const snapshot = entry.snapshot
  if (!snapshot || snapshot.bodyMarkdown === null) return null
  return { title: snapshot.title, body: snapshot.bodyMarkdown }
}

export async function readAssociations(
  page: DocsPage
): Promise<DocumentLink[]> {
  const rows = await prisma.docsPageLink.findMany({
    where: {
      tenantId: page.tenantId,
      projectId: page.projectId,
      pageId: page.id,
      NOT: { targetType: 'docs-page' },
    },
    select: { targetType: true, targetId: true, relation: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  const all: DocumentLink[] = rows.map((row) => ({
    targetType: row.targetType as DocumentLink['targetType'],
    targetId: row.targetId,
    relation: row.relation as DocumentLink['relation'],
  }))
  return [
    ...new Map(
      all.map((link) => [
        JSON.stringify([link.targetType, link.targetId, link.relation]),
        link,
      ])
    ).values(),
  ]
}

export type PrimaryIssueRun = { issueId: string | null; runId: string | null }

/**
 * Batch the owning issue/run per page: the single `plans`-relation issue
 * link and the single `documents`-relation run link. Mirrors the legacy
 * page-level derivation exactly.
 */
export async function primaryIssueRunForPages(
  tenantId: string,
  pageIds: string[]
): Promise<Map<string, PrimaryIssueRun>> {
  const result = new Map<string, PrimaryIssueRun>(
    pageIds.map((id) => [id, { issueId: null, runId: null }])
  )
  if (pageIds.length === 0) return result
  const links = await prisma.docsPageLink.findMany({
    where: {
      tenantId,
      pageId: { in: pageIds },
      OR: [
        { targetType: 'issue', relation: 'plans' },
        { targetType: 'run', relation: 'documents' },
      ],
    },
    select: { pageId: true, targetType: true, targetId: true },
  })
  const issues = new Map<string, string[]>()
  const runs = new Map<string, string[]>()
  for (const link of links) {
    const bucket =
      link.targetType === 'issue'
        ? issues
        : link.targetType === 'run'
          ? runs
          : null
    if (!bucket) continue
    const list = bucket.get(link.pageId) ?? []
    list.push(link.targetId)
    bucket.set(link.pageId, list)
  }
  for (const [pageId, targetIds] of issues)
    if (targetIds.length === 1)
      result.set(pageId, {
        issueId: targetIds[0]!,
        runId: result.get(pageId)?.runId ?? null,
      })
  for (const [pageId, targetIds] of runs)
    if (targetIds.length === 1)
      result.set(pageId, {
        issueId: result.get(pageId)?.issueId ?? null,
        runId: targetIds[0]!,
      })
  return result
}

export type ListDocsPlansOptions = {
  limit: number
  startingAfter?: string
  status?: string
  kind?: string
  milestoneId?: string
}

export async function listPlans(
  tenantId: string,
  projectId: string,
  options: ListDocsPlansOptions
): Promise<DocsPage[]> {
  const { status, kind, milestoneId } = options
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      ...LIVE_PAGE,
      ...(milestoneId
        ? {
            links: {
              some: {
                tenantId,
                projectId,
                targetType: 'milestone',
                targetId: milestoneId,
              },
            },
          }
        : {}),
      OR: [
        ...(!kind || kind !== 'implementation'
          ? [
              {
                ...(kind
                  ? { planKind: kind }
                  : {
                      planKind: {
                        in: ['exploration', 'project', 'milestone-plan'],
                      },
                    }),
                ...(status ? { planStatus: status } : {}),
              },
            ]
          : []),
        ...(!kind || kind === 'implementation'
          ? [
              {
                planKind: 'issue-plan',
                ...(status === 'active'
                  ? { OR: [{ planStatus: 'active' }, { planStatus: null }] }
                  : status
                    ? { planStatus: status }
                    : {}),
              },
            ]
          : []),
      ],
    },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
}

/**
 * Plan context: runs pinned to the plan page id. Plan metadata needs no
 * query — the folded planKind / planStatus / planSummary columns hold it.
 */
export async function planContext(
  tenantId: string,
  projectId: string,
  pageId: string
) {
  const pinnedRuns = await prisma.run.findMany({
    where: { tenantId, projectId, planPageId: pageId },
    select: { id: true, planRevisionId: true },
    take: 100,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
  return { pinnedRuns }
}

export type SupersedesSession = {
  id: string
  successorDocsId: string
  predecessorDocsIds: string[]
  targetType: string
  targetId: string
  reason: string | null
  provenance: unknown
  createdAt: bigint
}

type SupersedesRow = {
  id: string
  pageId: string
  targetId: string
  metadata: unknown
  createdAt: bigint
}

function supersedesMetadata(row: SupersedesRow): {
  sessionId: string
  targetType: string
  targetId: string
  reason: string | null
  provenance: unknown
} | null {
  const metadata = row.metadata as {
    targetType?: unknown
    targetId?: unknown
    reason?: unknown
    provenance?: unknown
  } | null
  const sessionId = supersessionSessionId(row.metadata)
  if (
    !metadata ||
    !sessionId ||
    typeof metadata.targetType !== 'string' ||
    typeof metadata.targetId !== 'string'
  ) {
    return null
  }
  return {
    sessionId,
    targetType: metadata.targetType,
    targetId: metadata.targetId,
    reason: typeof metadata.reason === 'string' ? metadata.reason : null,
    provenance: metadata.provenance ?? null,
  }
}

/**
 * Plan lineage sessions touching a page, newest first. One link per
 * predecessor regroups by session id to reproduce session rows (id +
 * predecessorIds array). Multi-predecessor order is deterministic but not
 * guaranteed to match the source array order; single-predecessor sessions
 * (the observed shape) reproduce exactly.
 */
export async function listSupersedesLinks(
  tenantId: string,
  projectId: string,
  docsPageId: string
): Promise<SupersedesSession[]> {
  const rows = await prisma.docsPageLink.findMany({
    where: {
      tenantId,
      projectId,
      relation: 'supersedes',
      targetType: 'docs-page',
      OR: [{ pageId: docsPageId }, { targetId: docsPageId }],
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 500,
  })
  const sessions = new Map<string, SupersedesSession>()
  for (const row of [...rows].reverse()) {
    const metadata = supersedesMetadata(row)
    if (!metadata) continue
    const existing = sessions.get(metadata.sessionId)
    if (existing) {
      existing.predecessorDocsIds.push(row.targetId)
    } else {
      sessions.set(metadata.sessionId, {
        id: metadata.sessionId,
        successorDocsId: row.pageId,
        predecessorDocsIds: [row.targetId],
        targetType: metadata.targetType,
        targetId: metadata.targetId,
        reason: metadata.reason,
        provenance: metadata.provenance,
        createdAt: row.createdAt,
      })
    }
  }
  return [...sessions.values()]
    .sort((a, b) =>
      a.createdAt === b.createdAt
        ? a.id < b.id
          ? 1
          : a.id > b.id
            ? -1
            : 0
        : a.createdAt < b.createdAt
          ? 1
          : -1
    )
    .slice(0, 101)
}

export async function documentStanding(
  tenantId: string,
  projectId: string,
  docsPageIds: string[],
  issueId?: string
): Promise<
  Map<
    string,
    { planStanding: 'current' | 'previous' | null; linkRole: string | null }
  >
> {
  if (docsPageIds.length === 0) return new Map()
  const targetType = issueId ? 'issue' : 'project'
  const targetId = issueId ?? projectId
  const [links, supersedes] = await Promise.all([
    prisma.docsPageLink.findMany({
      where: {
        tenantId,
        projectId,
        targetType,
        targetId,
        pageId: { in: docsPageIds },
      },
      select: { pageId: true, relation: true },
    }),
    prisma.docsPageLink.findMany({
      where: {
        tenantId,
        projectId,
        relation: 'supersedes',
        targetType: 'docs-page',
        targetId: { in: docsPageIds },
      },
      select: { targetId: true, metadata: true },
    }),
  ])
  const previous = new Set(
    supersedes
      .filter((row) => {
        const metadata = row.metadata as { targetId?: unknown } | null
        return metadata?.targetId === targetId
      })
      .map((row) => row.targetId)
  )
  return new Map(
    docsPageIds.map((id) => {
      const role =
        links.find(
          (row) => row.pageId === id && row.relation === 'primary_plan'
        )?.relation ??
        links.find(
          (row) =>
            row.pageId === id &&
            [
              'supporting',
              'design',
              'research',
              'reference',
              'generated_reference',
            ].includes(row.relation)
        )?.relation ??
        links.find((row) => row.pageId === id)?.relation ??
        null
      return [
        id,
        {
          planStanding: previous.has(id)
            ? ('previous' as const)
            : role === 'primary_plan'
              ? ('current' as const)
              : null,
          linkRole: role,
        },
      ]
    })
  )
}
