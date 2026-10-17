import type { DocumentLink } from '@876/projects/contracts'
import type {
  DocsPage,
  DocsRevision,
  DocsRevisionSection,
} from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { legacyAssociations } from '../wiki/wiki.associations.repository.js'
import { rawKindOf } from './docs.serializers.js'
import { WIKI_BODY_SECTION_KEY, wikiIdAlias } from './wiki-migrate.js'

/**
 * Docs-native read repository backing the M3 compatibility API.
 *
 * Every function reads Docs tables only — no Wiki table is touched — and
 * returns rows plus the Wiki ids the compatibility serializers need.
 */

export type ResolvedDocsPage = {
  page: DocsPage
  wikiId: string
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
  if (direct) {
    const wikiId = await wikiIdForDocsPage(direct.id)
    if (wikiId) return { page: direct, wikiId }
    return { page: direct, wikiId: direct.id }
  }
  const alias = await prisma.docsAlias.findFirst({
    where: { tenantId, projectId, alias: wikiIdAlias(ref) },
    include: { page: true },
  })
  if (
    !alias ||
    alias.page.projectId !== projectId ||
    alias.page.lifecycle === 'archived'
  ) {
    return null
  }
  return { page: alias.page, wikiId: ref }
}

export async function wikiIdForDocsPage(
  docsPageId: string
): Promise<string | null> {
  const alias = await prisma.docsAlias.findFirst({
    where: { pageId: docsPageId, alias: { startsWith: 'wiki:' } },
    select: { alias: true },
  })
  if (!alias) return null
  return alias.alias.slice('wiki:'.length)
}

export async function wikiIdsForDocsPages(
  docsPageIds: string[]
): Promise<Map<string, string>> {
  if (docsPageIds.length === 0) return new Map()
  const aliases = await prisma.docsAlias.findMany({
    where: { pageId: { in: docsPageIds }, alias: { startsWith: 'wiki:' } },
    select: { pageId: true, alias: true },
  })
  return new Map(
    aliases.map((row) => [row.pageId, row.alias.slice('wiki:'.length)])
  )
}

export async function docsPageForWikiId(
  tenantId: string,
  projectId: string,
  wikiId: string
): Promise<DocsPage | null> {
  const alias = await prisma.docsAlias.findFirst({
    where: { tenantId, projectId, alias: wikiIdAlias(wikiId) },
    include: { page: true },
  })
  if (!alias || alias.page.lifecycle === 'archived') return null
  return alias.page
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
      const parent = await docsPageForWikiId(
        tenantId,
        projectId,
        options.parentPageId
      )
      if (!parent) return []
      parentDocsId = parent.id
    }
  }
  // The UI paginates with Wiki cursors; translate to the Docs cursor. An
  // untranslatable cursor passes through so Prisma raises the same
  // record-not-found error the Wiki query would raise.
  let cursor = options.startingAfter
  if (cursor) {
    const target = await docsPageForWikiId(tenantId, projectId, cursor)
    if (target) cursor = target.id
  }
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      ...LIVE_PAGE,
      ...(parentDocsId !== undefined ? { parentPageId: parentDocsId } : {}),
      ...(options.issueId
        ? {
            OR: [
              { wikiIssueId: options.issueId },
              {
                links: {
                  some: {
                    tenantId,
                    targetType: 'issue',
                    targetId: options.issueId,
                  },
                },
              },
            ],
          }
        : {}),
      ...(options.runId
        ? {
            OR: [
              { wikiRunId: options.runId },
              {
                links: {
                  some: {
                    tenantId,
                    targetType: 'run',
                    targetId: options.runId,
                  },
                },
              },
            ],
          }
        : {}),
    },
    cursor: cursor ? { id: cursor } : undefined,
    skip: cursor ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ updatedAt: 'desc' }, { wikiSourceId: 'desc' }],
  })
}

/**
 * M3 compat: translate a legacy raw-kind page filter to the folded planKind
 * column. Metadata rows exist only on kind='plan' pages, so raw 'plan' spans
 * the bare value plus every metadata kind. Remove in M6.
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
      OR: [
        { wikiRunId: runId },
        { links: { some: { tenantId, targetType: 'run', targetId: runId } } },
      ],
      ...LIVE_PAGE,
      ...(kind !== undefined ? planKindPredicateForRawKind(kind) : {}),
    },
    // Mirrors the legacy ByRun ordering exactly (no id tiebreak).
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
      OR: [
        { wikiIssueId: issueId },
        {
          links: { some: { tenantId, targetType: 'issue', targetId: issueId } },
        },
      ],
      ...LIVE_PAGE,
      ...(kind !== undefined ? planKindPredicateForRawKind(kind) : {}),
    },
    orderBy: [{ updatedAt: 'desc' }, { wikiSourceId: 'desc' }],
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
      key: WIKI_BODY_SECTION_KEY,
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
    where: { key: WIKI_BODY_SECTION_KEY, revision: { pageId: page.id } },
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
 * Revision history, newest first. Snapshot versions are the migration's
 * chronological sequence, which matches Wiki `planRevisionNumber` ordering
 * (verified: zero mismatches on the migrated corpus).
 */
export async function listRevisions(
  docsPageId: string,
  options: { limit: number; startingAfterWikiId?: string }
): Promise<DocsRevisionWithSnapshot[]> {
  const sections = await prisma.docsRevisionSection.findMany({
    where: { key: WIKI_BODY_SECTION_KEY, revision: { pageId: docsPageId } },
    include: { revision: true },
    orderBy: { version: 'desc' },
  })
  let items = sections.map((s) => ({
    revision: s.revision,
    snapshot: s as DocsRevisionSection,
  }))
  if (options.startingAfterWikiId) {
    const index = items.findIndex(
      (item) => item.revision.wikiSourceRef === options.startingAfterWikiId
    )
    items = index === -1 ? [] : items.slice(index + 1)
  }
  return items.slice(0, options.limit + 1)
}

export async function retrieveRevisionByWikiId(
  docsPageId: string,
  wikiRevisionId: string
): Promise<DocsRevisionWithSnapshot | null> {
  const revision = await prisma.docsRevision.findFirst({
    where: { pageId: docsPageId, wikiSourceRef: wikiRevisionId },
  })
  if (!revision) return null
  const snapshots = await snapshotsFor([revision])
  return { revision, snapshot: snapshots.get(revision.id) ?? null }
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
    // Mirrors the legacy association order exactly: migrated rows sort by
    // their Wiki association id; derived/supersession rows (null source)
    // sort after, deterministically.
    orderBy: [
      { wikiSourceId: { sort: 'asc', nulls: 'last' } },
      { targetType: 'asc' },
      { targetId: 'asc' },
      { relation: 'asc' },
    ],
  })
  const all: DocumentLink[] = [
    ...rows.map((row) => ({
      targetType: row.targetType as DocumentLink['targetType'],
      targetId: row.targetId,
      relation: row.relation as DocumentLink['relation'],
    })),
    ...legacyAssociations({
      issueId: page.wikiIssueId,
      runId: page.wikiRunId,
      kind: rawKindOf(page.planKind),
    }),
  ]
  return [
    ...new Map(
      all.map((link) => [
        JSON.stringify([link.targetType, link.targetId, link.relation]),
        link,
      ])
    ).values(),
  ]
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
  let cursor = options.startingAfter
  if (cursor) {
    const target = await docsPageForWikiId(tenantId, projectId, cursor)
    if (target) cursor = target.id
  }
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
        // Mirrors the legacy `kind: 'plan' + planMetadata is:` branch: with
        // meta-first folding, a metadata row exists exactly when planKind is
        // a metadata kind, so unfiltered lists exclude bare 'plan' rows.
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
    cursor: cursor ? { id: cursor } : undefined,
    skip: cursor ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ updatedAt: 'desc' }, { wikiSourceId: 'desc' }],
  })
}

/**
 * Plan context mirrors `wiki.plans.repository.planContext`: runs pinned to
 * the Wiki page id. Plan metadata needs no query — the folded planKind /
 * planStatus / planSummary columns already hold the metadata-first values.
 * The `run` table is not a Wiki table, so the pinned-runs query is unchanged.
 */
export async function planContext(
  tenantId: string,
  projectId: string,
  wikiId: string
) {
  const pinnedRuns = await prisma.run.findMany({
    where: { tenantId, projectId, planPageId: wikiId },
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
  wikiSupersessionId: string
  targetType: string
  targetId: string
  reason: string | null
  provenance: unknown
} | null {
  const metadata = row.metadata as {
    wikiSupersessionId?: unknown
    targetType?: unknown
    targetId?: unknown
    reason?: unknown
    provenance?: unknown
  } | null
  if (
    !metadata ||
    typeof metadata.wikiSupersessionId !== 'string' ||
    typeof metadata.targetType !== 'string' ||
    typeof metadata.targetId !== 'string'
  ) {
    return null
  }
  return {
    wikiSupersessionId: metadata.wikiSupersessionId,
    targetType: metadata.targetType,
    targetId: metadata.targetId,
    reason: typeof metadata.reason === 'string' ? metadata.reason : null,
    provenance: metadata.provenance ?? null,
  }
}

/**
 * Plan lineage sessions touching a page, newest first. The migration writes
 * one link per predecessor, so rows regroup by wikiSupersessionId to
 * reproduce the legacy session rows (id + predecessorIds array). Link ids
 * are random UUIDs, so multi-predecessor order is deterministic but not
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
    const existing = sessions.get(metadata.wikiSupersessionId)
    if (existing) {
      existing.predecessorDocsIds.push(row.targetId)
    } else {
      sessions.set(metadata.wikiSupersessionId, {
        id: metadata.wikiSupersessionId,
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
