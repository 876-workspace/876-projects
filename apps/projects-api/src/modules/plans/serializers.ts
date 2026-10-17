import {
  planSchema,
  planSummarySchema,
  planWebUrl,
  type DocumentLink,
} from '@876/projects/contracts'
import type {
  Plan,
  PlanRevision,
  Prisma,
} from '../../db/generated/prisma/client.js'
import {
  serializePlanPage,
  serializePlanRevision,
  type PlanPageRow,
  type PlanRevisionRow,
} from './plan-serializers.js'
import type { PrimaryIssueRun } from './plans.reads.js'

/**
 * Reconstruct the raw page kind from the folded kind. Metadata kinds
 * (exploration/project/milestone-plan) and bare plan rows imply raw 'plan'.
 */
export function rawKindOf(kind: string | null): string | null {
  if (kind === null) return null
  if (kind === 'issue-plan') return 'issue-plan'
  if (
    kind === 'plan' ||
    kind === 'exploration' ||
    kind === 'project' ||
    kind === 'milestone-plan'
  )
    return 'plan'
  return kind
}

export function toPlanRow(plan: Plan, ownership: PrimaryIssueRun): PlanPageRow {
  const rawKind = rawKindOf(plan.kind)
  return {
    id: plan.id,
    tenantId: plan.tenantId,
    projectId: plan.projectId,
    slug: plan.key,
    title: plan.title,
    parentPageId: null,
    issueId: ownership.issueId,
    runId: ownership.runId,
    kind: rawKind,
    // The page shape returns page-level plan columns, which writers only
    // set on issue-plan pages. Folded values on 'plan' pages must not leak
    // into the page shape; the plan sub-API reads the folded columns
    // separately.
    planStatus: rawKind === 'issue-plan' ? plan.status : null,
    planSourceRef: plan.sourceRef,
    planSummary: rawKind === 'issue-plan' ? plan.summary : null,
    // The raw current-revision pointer (null when unset), never the
    // resolved latest revision.
    currentRevisionId: plan.currentRevisionId,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  }
}

export function toPlanRevisionRow(
  planId: string,
  revision: PlanRevision
): PlanRevisionRow {
  return {
    id: revision.id,
    tenantId: revision.tenantId,
    pageId: planId,
    title: revision.title,
    body: revision.bodyMarkdown,
    contentFormat: revision.contentFormat,
    contentJson: (revision.contentJson ?? null) as Prisma.JsonValue | null,
    authorUserId:
      revision.draftedByKind === 'user' ? revision.draftedById : null,
    authorExecutionId:
      revision.draftedByKind === 'execution' ? revision.draftedById : null,
    createdAt: revision.createdAt,
  }
}

export function serializePlanRecord(
  plan: Plan,
  ownership: PrimaryIssueRun,
  latest: PlanRevision | null,
  revisionCount: number
) {
  const revisionRow = latest ? toPlanRevisionRow(plan.id, latest) : null
  return serializePlanPage(
    toPlanRow(plan, ownership),
    revisionRow?.body ?? '',
    revisionCount,
    revisionRow
  )
}

/**
 * The `retrievePlanSnapshot` response shape — the full plan serialized with
 * one revision's values overlaid, plus the serialized revision.
 */
export function serializePlanSnapshot(
  plan: ReturnType<typeof serializePlanRecord>,
  revisionId: string,
  revision: PlanRevision,
  current: {
    status: string | null
    summary: string | null
    sourceRef: string | null
  }
) {
  const revisionRow = toPlanRevisionRow(plan.id, revision)
  return {
    page: {
      ...plan,
      title: revisionRow.title,
      body: revisionRow.body,
      contentFormat: revisionRow.contentFormat,
      content: revisionRow.contentJson ?? null,
      currentRevisionId: revisionId,
      authorUserId: revisionRow.authorUserId,
      authorExecutionId: revisionRow.authorExecutionId,
      planStatus: current.status ?? 'active',
      planSummary: current.summary ?? null,
      planSourceRef: current.sourceRef ?? null,
      revisionCount: revision.number,
      updatedAt: Number(revision.createdAt),
    },
    revision: serializePlanRevision(revisionRow),
  }
}

export function serializePlanRevisionRecord(
  planId: string,
  revision: PlanRevision
) {
  return serializePlanRevision(toPlanRevisionRow(planId, revision))
}

export { serializePlanPageSummary } from './plan-serializers.js'

// Raw plan kinds the plan sub-API accepts. A 'plan' row without metadata
// parses `kind: undefined` and throws the same Zod error the legacy path
// throws.
const PLAN_LIST_KINDS = new Set([
  'issue-plan',
  'plan',
  'exploration',
  'project',
  'milestone-plan',
])

export function isPlanKind(kind: string | null): boolean {
  return kind !== null && PLAN_LIST_KINDS.has(kind)
}

/**
 * The legacy `summarizePlan` branching: issue-plan rows report kind
 * 'implementation' with row-level status/summary; 'plan' rows report the
 * folded values; a 'plan' row without metadata parses `kind: undefined`
 * and throws the same Zod error the legacy path throws.
 */
export function serializePlanSummary(params: {
  plan: Plan
  format: 'markdown' | 'richdoc'
  revisionCount: number
}) {
  const { plan, format, revisionCount } = params
  const isIssuePlan = plan.kind === 'issue-plan'
  const missingMetadata = plan.kind === 'plan'
  return planSummarySchema.parse({
    object: 'projects.plan',
    id: plan.id,
    projectId: plan.projectId,
    title: plan.title,
    kind: isIssuePlan
      ? 'implementation'
      : missingMetadata
        ? undefined
        : plan.kind,
    status: isIssuePlan
      ? (plan.status ?? 'active')
      : missingMetadata
        ? undefined
        : plan.status,
    summary: plan.summary,
    format,
    updatedAt: Number(plan.updatedAt),
    currentRevision: revisionCount,
    webUrl: planWebUrl(
      plan.projectId,
      plan.id,
      process.env.PROJECTS_WEB_URL ?? process.env.NEXT_PUBLIC_PROJECTS_URL
    ),
  })
}

export function serializePlanDetail(params: {
  plan: Plan
  ownership: PrimaryIssueRun
  latest: PlanRevision | null
  format: 'markdown' | 'richdoc'
  revisionCount: number
  associations: (DocumentLink & { title?: string | null })[]
  pinnedRuns: { id: string; planRevisionId: string | null }[]
}) {
  const { plan, ownership, latest, format, revisionCount } = params
  return planSchema.parse({
    ...serializePlanSummary({ plan, format, revisionCount }),
    page: serializePlanRecord(plan, ownership, latest, revisionCount),
    associations: params.associations,
    pinnedRuns: params.pinnedRuns,
  })
}
