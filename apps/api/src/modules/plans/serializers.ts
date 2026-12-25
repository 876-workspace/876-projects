import {
  planStatusSchema,
  planSchema,
  planSummarySchema,
  planFeedbackSchema,
  planWebUrl,
  type DocumentLink,
  type PlanFeedback,
} from '@876/projects/contracts'
import { projectsWebOrigin } from '@876/projects/shared/projects-origins'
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
 * (exploration/project/goal-plan) and bare plan rows imply raw 'plan'.
 */
export function rawKindOf(kind: string | null): string | null {
  if (kind === null) return null
  if (kind === 'issue-plan') return 'issue-plan'
  if (
    kind === 'plan' ||
    kind === 'exploration' ||
    kind === 'project' ||
    kind === 'goal-plan'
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
    planId,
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
  const status = requirePlanStatus(current.status)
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
      planStatus: status,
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

/** The stored kinds that are plans; the rest are documents of a plan. */
export const PLAN_LIST_KINDS: ReadonlySet<string> = new Set([
  'issue-plan',
  'exploration',
  'project',
  'goal-plan',
])

function requirePlanStatus(status: string | null): string {
  const parsed = planStatusSchema.safeParse(status)
  if (!parsed.success)
    throw new Error(`Invalid canonical Plan status: ${status}`)
  return parsed.data
}

export function isPlanKind(kind: string | null): boolean {
  return kind !== null && PLAN_LIST_KINDS.has(kind)
}

export function serializePlanSummary(params: {
  plan: Plan
  format: 'markdown' | 'richdoc'
  revisionCount: number
}) {
  const { plan, format, revisionCount } = params
  const isIssuePlan = plan.kind === 'issue-plan'
  const status = requirePlanStatus(plan.status)
  return planSummarySchema.parse({
    object: 'projects.plan',
    id: plan.id,
    projectId: plan.projectId,
    slug: plan.key,
    sourceFolder: plan.sourceRef?.startsWith('plan:')
      ? plan.sourceRef.slice('plan:'.length) : null,
    title: plan.title,
    kind: isIssuePlan ? 'implementation' : plan.kind,
    status,
    summary: plan.summary,
    format,
    updatedAt: Number(plan.updatedAt),
    currentRevision: revisionCount,
    webUrl: planWebUrl(plan.projectId, plan.id, projectsWebOrigin(process.env)),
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

export function serializePlanFeedback(row: {
  id: string
  tenantId?: string
  projectId?: string
  planId: string
  revisionId: string
  blockId: string
  kind: string
  payload: unknown
  authorUserId: string
  resolvedByRevisionId: string | null
  createdAt: bigint | number
}): PlanFeedback {
  return planFeedbackSchema.parse({
    object: 'projects.plan-feedback',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    planId: row.planId,
    revisionId: row.revisionId,
    blockId: row.blockId,
    kind: row.kind,
    payload: row.payload,
    authorUserId: row.authorUserId,
    resolvedByRevisionId: row.resolvedByRevisionId,
    createdAt: Number(row.createdAt),
  })
}
