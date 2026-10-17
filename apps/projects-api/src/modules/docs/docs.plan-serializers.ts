import { fromDbUnixSeconds } from '../../platform/timestamps.js'

export type PlanPageRow = {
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
  createdAt: bigint | number
  updatedAt: bigint | number
}

export type PlanRevisionRow = {
  id: string
  tenantId: string
  pageId: string
  title: string
  body: string
  contentFormat: string
  contentJson: unknown
  authorUserId: string | null
  authorExecutionId: string | null
  createdAt: bigint | number
}

export type SerializedPlanPage = {
  planStanding?: 'current' | 'previous' | null
  linkRole?: string | null
  object: 'projects.plan-page'
  id: string
  tenantId: string
  projectId: string
  slug: string
  title: string
  body: string
  contentFormat: string
  content: unknown
  currentRevisionId: string | null
  parentPageId: string | null
  issueId: string | null
  runId: string | null
  kind: string | null
  planStatus: string | null
  planSourceRef: string | null
  planSummary: string | null
  revisionCount: number
  authorUserId: string | null
  authorExecutionId: string | null
  createdAt: number
  updatedAt: number
}

export type SerializedPlanRevision = {
  object: 'projects.plan-revision'
  id: string
  pageId: string
  title: string
  body: string
  contentFormat: string
  content: unknown
  authorUserId: string | null
  authorExecutionId: string | null
  createdAt: number
}

export function serializePlanPageSummary(
  row: PlanPageRow
): Omit<
  SerializedPlanPage,
  | 'body'
  | 'content'
  | 'contentFormat'
  | 'revisionCount'
  | 'authorUserId'
  | 'authorExecutionId'
> {
  return {
    object: 'projects.plan-page',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    slug: row.slug,
    title: row.title,
    currentRevisionId: row.currentRevisionId,
    parentPageId: row.parentPageId,
    issueId: row.issueId,
    runId: row.runId,
    kind: row.kind,
    planStatus: row.planStatus,
    planSourceRef: row.planSourceRef,
    planSummary: row.planSummary,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
export function serializePlanPage(
  row: PlanPageRow,
  body: string,
  revisionCount: number,
  latest: PlanRevisionRow | null = null
): SerializedPlanPage {
  return {
    ...serializePlanPageSummary(row),
    body,
    contentFormat: latest?.contentFormat ?? 'markdown',
    content: latest?.contentJson ?? null,
    currentRevisionId: row.currentRevisionId,
    revisionCount,
    authorUserId: latest?.authorUserId ?? null,
    authorExecutionId: latest?.authorExecutionId ?? null,
  }
}

export function serializePlanRevision(
  row: PlanRevisionRow
): SerializedPlanRevision {
  return {
    object: 'projects.plan-revision',
    id: row.id,
    pageId: row.pageId,
    title: row.title,
    body: row.body,
    contentFormat: row.contentFormat,
    content: (row.contentJson ?? null) as unknown,
    authorUserId: row.authorUserId,
    authorExecutionId: row.authorExecutionId,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}
