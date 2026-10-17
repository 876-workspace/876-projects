import {
  planSchema,
  planSummarySchema,
  planWebUrl,
  type DocumentLink,
} from '@876/projects/contracts'
import type { DocsPage, Prisma } from '../../db/generated/prisma/client.js'
import {
  serializeWikiPage,
  serializeWikiRevision,
  type WikiPageRow,
  type WikiRevisionRow,
} from '../wiki/wiki.serializers.js'
import type { DocsRevisionWithSnapshot } from './docs.repository.js'

/**
 * Compatibility serializers: Docs rows are adapted into Wiki row shapes so
 * the M3 API returns byte-identical payloads to the Wiki API.
 */

function richDocVersion(
  contentJson: Prisma.JsonValue | null | undefined
): number | null {
  if (
    !contentJson ||
    typeof contentJson !== 'object' ||
    Array.isArray(contentJson)
  )
    return null
  const record = contentJson as Record<string, unknown>
  return typeof record.version === 'number' ? record.version : null
}

/**
 * M3 compat: reconstruct the legacy raw page kind from the folded planKind.
 * Metadata rows exist only on kind='plan' pages (verified at migration), so
 * any metadata kind implies a raw 'plan' kind. Remove in M6.
 */
export function rawKindOf(planKind: string | null): string | null {
  if (planKind === null) return null
  if (planKind === 'issue-plan') return 'issue-plan'
  if (
    planKind === 'plan' ||
    planKind === 'exploration' ||
    planKind === 'project' ||
    planKind === 'milestone-plan'
  )
    return 'plan'
  return planKind
}

export function toWikiPageRow(
  page: DocsPage,
  wikiId: string,
  wikiParentId: string | null
): WikiPageRow {
  const rawKind = rawKindOf(page.planKind)
  return {
    id: wikiId,
    tenantId: page.tenantId,
    projectId: page.projectId,
    slug: page.key,
    title: page.title,
    parentPageId: wikiParentId,
    issueId: page.wikiIssueId,
    runId: page.wikiRunId,
    kind: rawKind,
    // The Wiki page API returns page-level plan columns, which writers only
    // set on issue-plan pages. Folded metadata values on 'plan' pages must
    // not leak into the page shape; the plan sub-API reads the folded
    // columns separately.
    planStatus: rawKind === 'issue-plan' ? page.planStatus : null,
    planSourceRef: page.planSourceRef,
    planSummary: rawKind === 'issue-plan' ? page.planSummary : null,
    // The legacy API returns the raw currentRevisionId pointer (null when
    // unset), never the resolved latest revision. Mirrored verbatim.
    currentRevisionId: page.wikiCurrentRevisionId,
    deletedAt: null,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
  }
}

export function toWikiRevisionRow(
  wikiPageId: string,
  entry: DocsRevisionWithSnapshot
): WikiRevisionRow | null {
  const wikiRevisionId = entry.revision.wikiSourceRef
  if (!wikiRevisionId || !entry.snapshot) return null
  return {
    id: wikiRevisionId,
    tenantId: entry.revision.tenantId,
    pageId: wikiPageId,
    title: entry.snapshot.title,
    body: entry.snapshot.bodyMarkdown ?? '',
    contentFormat: entry.snapshot.contentFormat ?? 'markdown',
    contentJson: (entry.snapshot.contentJson ??
      null) as Prisma.JsonValue | null,
    contentSchemaVersion: richDocVersion(entry.snapshot.contentJson),
    authorUserId:
      entry.revision.draftedByKind === 'user'
        ? entry.revision.draftedById
        : null,
    authorExecutionId:
      entry.revision.draftedByKind === 'execution'
        ? entry.revision.draftedById
        : null,
    createdAt: entry.revision.createdAt,
  }
}

export function serializeDocsPage(
  page: DocsPage,
  wikiId: string,
  wikiParentId: string | null,
  latest: DocsRevisionWithSnapshot | null,
  revisionCount: number
) {
  const revisionRow = latest ? toWikiRevisionRow(wikiId, latest) : null
  return serializeWikiPage(
    toWikiPageRow(page, wikiId, wikiParentId),
    revisionRow?.body ?? '',
    revisionCount,
    revisionRow
  )
}

/**
 * M3 compat: Docs equivalent of `retrievePlanSnapshot`'s response shape — the
 * full page serialized with one revision's values overlaid, plus the
 * serialized revision. Returns null when the revision has no body snapshot.
 */
export function serializeDocsPlanSnapshot(
  page: ReturnType<typeof serializeDocsPage>,
  wikiRevisionId: string,
  entry: DocsRevisionWithSnapshot
) {
  const revisionRow = toWikiRevisionRow(page.id, entry)
  if (!revisionRow) return null
  return {
    page: {
      ...page,
      title: revisionRow.title,
      body: revisionRow.body,
      contentFormat: revisionRow.contentFormat,
      content: revisionRow.contentJson,
      contentSchemaVersion: revisionRow.contentSchemaVersion,
      currentRevisionId: wikiRevisionId,
      authorUserId: revisionRow.authorUserId,
      authorExecutionId: revisionRow.authorExecutionId,
      planStatus: entry.revision.planStatus ?? 'active',
      planSummary: entry.revision.planSummary ?? null,
      planSourceRef: entry.revision.planSourceRef ?? null,
      revisionCount: entry.revision.planRevisionNumber ?? 1,
      updatedAt: Number(entry.revision.createdAt),
    },
    revision: serializeWikiRevision(revisionRow),
  }
}

export function serializeDocsRevision(
  wikiPageId: string,
  entry: DocsRevisionWithSnapshot
) {
  const row = toWikiRevisionRow(wikiPageId, entry)
  if (!row) return null
  return serializeWikiRevision(row)
}

// M3 compat: raw page kinds the legacy plan sub-API accepts. The folded
// planKind already holds metadata-first values, so 'plan' with missing
// metadata still passes the kind gate and fails summary parsing exactly like
// the legacy `metadata?.kind` undefined path. Remove in M6.
const DOCS_PLAN_KINDS = new Set([
  'issue-plan',
  'plan',
  'exploration',
  'project',
  'milestone-plan',
])

export function isDocsPlanKind(planKind: string | null): boolean {
  return planKind !== null && DOCS_PLAN_KINDS.has(planKind)
}

/**
 * M3 compat: Docs equivalent of the legacy `summarizePlan`. Mirrors its
 * branching exactly: issue-plan pages report kind 'implementation' with
 * page-level status/summary; 'plan' pages report the folded metadata values;
 * a 'plan' page without metadata parses `kind: undefined` and throws the
 * same Zod error the legacy path throws.
 */
export function serializeDocsPlanSummary(params: {
  page: DocsPage
  wikiId: string
  format: 'markdown' | 'richdoc'
  revisionCount: number
}) {
  const { page, wikiId, format, revisionCount } = params
  const isIssuePlan = page.planKind === 'issue-plan'
  const missingMetadata = page.planKind === 'plan'
  return planSummarySchema.parse({
    object: 'projects.plan',
    id: wikiId,
    projectId: page.projectId,
    title: page.title,
    kind: isIssuePlan
      ? 'implementation'
      : missingMetadata
        ? undefined
        : page.planKind,
    status: isIssuePlan
      ? (page.planStatus ?? 'active')
      : missingMetadata
        ? undefined
        : page.planStatus,
    summary: page.planSummary,
    format,
    updatedAt: Number(page.updatedAt),
    currentRevision: revisionCount,
    webUrl: planWebUrl(
      page.projectId,
      wikiId,
      process.env.PROJECTS_WEB_URL ?? process.env.NEXT_PUBLIC_PROJECTS_URL
    ),
  })
}

export function serializeDocsPlan(params: {
  page: DocsPage
  wikiId: string
  wikiParentId: string | null
  latest: DocsRevisionWithSnapshot | null
  format: 'markdown' | 'richdoc'
  revisionCount: number
  associations: (DocumentLink & { title?: string | null })[]
  pinnedRuns: { id: string; planRevisionId: string | null }[]
}) {
  const { page, wikiId, wikiParentId, latest, format, revisionCount } = params
  return planSchema.parse({
    ...serializeDocsPlanSummary({ page, wikiId, format, revisionCount }),
    page: serializeDocsPage(page, wikiId, wikiParentId, latest, revisionCount),
    associations: params.associations,
    pinnedRuns: params.pinnedRuns,
  })
}
