import { generateId } from '../../platform/ids.js'

/**
 * Wiki → Docs one-way migration transformer (M2).
 *
 * Pure mapping functions below are unit-tested without a database; the
 * runner at the bottom orchestrates the two-pass write (pages first, then
 * parent links once every Docs id is known).
 */

export const WIKI_BODY_SECTION_KEY = 'body'
export const WIKI_ID_ALIAS_PREFIX = 'wiki:'

export type WikiPageInput = {
  id: string
  tenantId: string
  projectId: string
  slug: string
  title: string
  parentPageId: string | null
  issueId: string | null
  runId: string | null
  kind: string | null
  planStatus: string | null
  planSourceRef: string | null
  planSummary: string | null
  currentRevisionId: string | null
  deletedAt: bigint | null
  createdAt: bigint
  updatedAt: bigint
}

export type WikiRevisionInput = {
  id: string
  tenantId: string
  pageId: string
  title: string
  body: string
  contentFormat: string | null
  contentJson: unknown
  authorUserId: string | null
  authorExecutionId: string | null
  planStatus: string | null
  planSummary: string | null
  planSourceRef: string | null
  planRevisionNumber: number | null
  createdAt: bigint
}

export type WikiAssociationInput = {
  id: string
  tenantId: string
  projectId: string
  pageId: string
  targetType: string
  targetId: string
  relation: string
  createdByUserId: string | null
  createdByExecutionId: string | null
  createdAt: bigint
}

export type WikiPlanMetadataInput = {
  pageId: string
  kind: string
  status: string
  summary: string | null
}

export type WikiSupersessionInput = {
  id: string
  tenantId: string
  projectId: string
  successorId: string
  predecessorIds: string[]
  targetType: string
  targetId: string
  reason: string | null
  provenance: unknown
  createdAt: bigint
}

export type DocsMode =
  | 'overview'
  | 'tutorial'
  | 'how-to'
  | 'reference'
  | 'explanation'
  | 'runbook'
  | 'architecture'

const KIND_TO_MODE: Record<string, DocsMode> = {
  runbook: 'runbook',
  'decision-record': 'explanation',
  investigation: 'explanation',
  specification: 'reference',
}

export function resolveDocsMode(kind: string | null): DocsMode {
  if (kind && KIND_TO_MODE[kind]) return KIND_TO_MODE[kind]
  return 'overview'
}

export function planFieldsOf(
  page: WikiPageInput,
  meta: WikiPlanMetadataInput | null
): {
  planKind: string | null
  planStatus: string | null
  planSummary: string | null
} {
  // Metadata-first: the Wiki API reads kind/status/summary for kind='plan'
  // pages from WikiPlanMetadata, ignoring the page-level columns. Metadata
  // rows only exist on kind='plan' pages, so issue-plan and document kinds
  // still fall through to the page columns.
  return {
    planKind: meta?.kind ?? page.kind ?? null,
    planStatus: meta?.status ?? page.planStatus ?? null,
    planSummary: meta?.summary ?? page.planSummary ?? null,
  }
}

/** Latest revision wins: explicit current pointer, else max createdAt (id breaks ties). */
export function pickLatestRevision(
  page: WikiPageInput,
  revisions: WikiRevisionInput[]
): WikiRevisionInput | null {
  if (revisions.length === 0) return null
  if (page.currentRevisionId) {
    const current = revisions.find((r) => r.id === page.currentRevisionId)
    if (current) return current
  }
  return [...revisions].sort((a, b) =>
    a.createdAt === b.createdAt
      ? a.id < b.id
        ? -1
        : 1
      : a.createdAt < b.createdAt
        ? -1
        : 1
  )[revisions.length - 1]
}

export function draftedByOf(revision: WikiRevisionInput): {
  kind: 'execution' | 'user'
  id: string | null
} {
  if (revision.authorExecutionId)
    return { kind: 'execution', id: revision.authorExecutionId }
  if (revision.authorUserId) return { kind: 'user', id: revision.authorUserId }
  return { kind: 'user', id: null }
}

export function orderRevisions(
  revisions: WikiRevisionInput[]
): WikiRevisionInput[] {
  return [...revisions].sort((a, b) =>
    a.createdAt === b.createdAt
      ? a.id < b.id
        ? -1
        : 1
      : a.createdAt < b.createdAt
        ? -1
        : 1
  )
}

export function wikiIdAlias(wikiPageId: string): string {
  return `${WIKI_ID_ALIAS_PREFIX}${wikiPageId}`
}

/** Docs ids minted for one Wiki page before the write pass. */
export function mintPageIds(revisionCount: number): {
  pageId: string
  sectionId: string
  navId: string
  aliasId: string
  searchId: string
  revisionIds: string[]
  snapshotIds: string[]
  publicationId: string
} {
  return {
    pageId: generateId('docsPage'),
    sectionId: generateId('docsSection'),
    navId: generateId('docsNavigation'),
    aliasId: generateId('docsAlias'),
    searchId: generateId('docsSearchDocument'),
    revisionIds: Array.from({ length: revisionCount }, () =>
      generateId('docsRevision')
    ),
    snapshotIds: Array.from({ length: revisionCount }, () =>
      generateId('docsRevisionSection')
    ),
    publicationId: generateId('docsPublication'),
  }
}

export type MintedPageIds = ReturnType<typeof mintPageIds>

export function hasAssociationCovering(
  associations: WikiAssociationInput[],
  targetType: string,
  targetId: string
): boolean {
  return associations.some(
    (a) => a.targetType === targetType && a.targetId === targetId
  )
}
