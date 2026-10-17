import {
  planSchema,
  planSummarySchema,
  planWebUrl,
  type DocumentLink,
} from '@876/projects/contracts'
import type { DocsPage, Prisma } from '../../db/generated/prisma/client.js'
import {
  serializePlanPage,
  serializePlanRevision,
  type PlanPageRow,
  type PlanRevisionRow,
} from './docs.plan-serializers.js'
import type { DocsRevisionWithSnapshot } from './docs.repository.js'
import type { PrimaryIssueRun } from './docs.repository.js'

/**
 * Reconstruct the raw page kind from the folded planKind. Metadata kinds
 * (exploration/project/milestone-plan) and bare plan rows imply raw 'plan'.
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

export function toPlanPageRow(
  page: DocsPage,
  ownership: PrimaryIssueRun,
  parentId: string | null
): PlanPageRow {
  const rawKind = rawKindOf(page.planKind)
  return {
    id: page.id,
    tenantId: page.tenantId,
    projectId: page.projectId,
    slug: page.key,
    title: page.title,
    parentPageId: parentId,
    issueId: ownership.issueId,
    runId: ownership.runId,
    kind: rawKind,
    // The page shape returns page-level plan columns, which writers only
    // set on issue-plan pages. Folded values on 'plan' pages must not leak
    // into the page shape; the plan sub-API reads the folded columns
    // separately.
    planStatus: rawKind === 'issue-plan' ? page.planStatus : null,
    planSourceRef: page.planSourceRef,
    planSummary: rawKind === 'issue-plan' ? page.planSummary : null,
    // The raw published-revision pointer (null when unset), never the
    // resolved latest revision.
    currentRevisionId: page.publishedRevisionId,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
  }
}

export function toPlanRevisionRow(
  pageId: string,
  entry: DocsRevisionWithSnapshot
): PlanRevisionRow | null {
  if (!entry.snapshot) return null
  return {
    id: entry.revision.id,
    tenantId: entry.revision.tenantId,
    pageId,
    title: entry.snapshot.title,
    body: entry.snapshot.bodyMarkdown ?? '',
    contentFormat: entry.snapshot.contentFormat ?? 'markdown',
    contentJson: (entry.snapshot.contentJson ??
      null) as Prisma.JsonValue | null,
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
  ownership: PrimaryIssueRun,
  parentId: string | null,
  latest: DocsRevisionWithSnapshot | null,
  revisionCount: number
) {
  const revisionRow = latest ? toPlanRevisionRow(page.id, latest) : null
  return serializePlanPage(
    toPlanPageRow(page, ownership, parentId),
    revisionRow?.body ?? '',
    revisionCount,
    revisionRow
  )
}

/**
 * The `retrievePlanSnapshot` response shape — the full page serialized with
 * one revision's values overlaid, plus the serialized revision. Returns
 * null when the revision has no body snapshot.
 */
export function serializeDocsPlanSnapshot(
  page: ReturnType<typeof serializeDocsPage>,
  revisionId: string,
  entry: DocsRevisionWithSnapshot,
  plan: {
    status: string | null
    summary: string | null
    sourceRef: string | null
  }
) {
  const revisionRow = toPlanRevisionRow(page.id, entry)
  if (!revisionRow) return null
  return {
    page: {
      ...page,
      title: revisionRow.title,
      body: revisionRow.body,
      contentFormat: revisionRow.contentFormat,
      content: revisionRow.contentJson ?? null,
      currentRevisionId: revisionId,
      authorUserId: revisionRow.authorUserId,
      authorExecutionId: revisionRow.authorExecutionId,
      planStatus: plan.status ?? 'active',
      planSummary: plan.summary ?? null,
      planSourceRef: plan.sourceRef ?? null,
      revisionCount: entry.snapshot?.version ?? 1,
      updatedAt: Number(entry.revision.createdAt),
    },
    revision: serializePlanRevision(revisionRow),
  }
}

export function serializeDocsRevision(
  pageId: string,
  entry: DocsRevisionWithSnapshot
) {
  const row = toPlanRevisionRow(pageId, entry)
  if (!row) return null
  return serializePlanRevision(row)
}

// Raw page kinds the plan sub-API accepts. A 'plan' page without metadata
// parses `kind: undefined` and throws the same Zod error the legacy path
// throws.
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
 * The legacy `summarizePlan` branching: issue-plan pages report kind
 * 'implementation' with page-level status/summary; 'plan' pages report the
 * folded values; a 'plan' page without metadata parses `kind: undefined`
 * and throws the same Zod error the legacy path throws.
 */
export function serializeDocsPlanSummary(params: {
  page: DocsPage
  format: 'markdown' | 'richdoc'
  revisionCount: number
}) {
  const { page, format, revisionCount } = params
  const isIssuePlan = page.planKind === 'issue-plan'
  const missingMetadata = page.planKind === 'plan'
  return planSummarySchema.parse({
    object: 'projects.plan',
    id: page.id,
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
      page.id,
      process.env.PROJECTS_WEB_URL ?? process.env.NEXT_PUBLIC_PROJECTS_URL
    ),
  })
}

export function serializeDocsPlan(params: {
  page: DocsPage
  ownership: PrimaryIssueRun
  parentId: string | null
  latest: DocsRevisionWithSnapshot | null
  format: 'markdown' | 'richdoc'
  revisionCount: number
  associations: (DocumentLink & { title?: string | null })[]
  pinnedRuns: { id: string; planRevisionId: string | null }[]
}) {
  const { page, ownership, parentId, latest, format, revisionCount } = params
  return planSchema.parse({
    ...serializeDocsPlanSummary({ page, format, revisionCount }),
    page: serializeDocsPage(page, ownership, parentId, latest, revisionCount),
    associations: params.associations,
    pinnedRuns: params.pinnedRuns,
  })
}
