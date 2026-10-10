import { fromDbUnixSeconds } from '../../platform/timestamps.js'

export type WikiPageRow = {
  id: string
  tenantId: string
  projectId: string
  slug: string
  title: string
  parentPageId: string | null
  issueId: string | null
  implementationRunId: string | null
  kind: string | null
  implementationPlanStatus: string | null
  implementationPlanSourceRef: string | null
  implementationPlanSummary: string | null
  currentRevisionId: string | null
  deletedAt: bigint | number | null
  createdAt: bigint | number
  updatedAt: bigint | number
}

export type WikiRevisionRow = {
  planRevisionNumber?: number | null
  planStatus?: string | null
  planSummary?: string | null
  planSourceRef?: string | null
  id: string
  tenantId: string
  pageId: string
  title: string
  body: string
  contentFormat: string
  contentJson: unknown
  contentSchemaVersion: number | null
  authorUserId: string | null
  authorExecutionId: string | null
  createdAt: bigint | number
}

export type SerializedWikiPage = {
  object: 'projects.wiki-page'
  id: string
  tenantId: string
  projectId: string
  slug: string
  title: string
  body: string
  contentFormat: string
  content: unknown
  contentSchemaVersion: number | null
  currentRevisionId: string | null
  parentPageId: string | null
  issueId: string | null
  implementationRunId: string | null
  kind: string | null
  implementationPlanStatus: string | null
  implementationPlanSourceRef: string | null
  implementationPlanSummary: string | null
  revisionCount: number
  authorUserId: string | null
  authorExecutionId: string | null
  createdAt: number
  updatedAt: number
}

export type SerializedWikiRevision = {
  object: 'projects.wiki-revision'
  id: string
  pageId: string
  title: string
  body: string
  contentFormat: string
  content: unknown
  contentSchemaVersion: number | null
  authorUserId: string | null
  authorExecutionId: string | null
  createdAt: number
}

export type SerializedWikiTombstone = {
  object: 'projects.wiki-page'
  id: string
  deleted: true
}

export function serializeWikiPageSummary(
  row: WikiPageRow
): Omit<
  SerializedWikiPage,
  | 'body'
  | 'content'
  | 'contentFormat'
  | 'contentSchemaVersion'
  | 'revisionCount'
  | 'authorUserId'
  | 'authorExecutionId'
> {
  return {
    object: 'projects.wiki-page',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    slug: row.slug,
    title: row.title,
    currentRevisionId: row.currentRevisionId,
    parentPageId: row.parentPageId,
    issueId: row.issueId,
    implementationRunId: row.implementationRunId,
    kind: row.kind,
    implementationPlanStatus: row.implementationPlanStatus,
    implementationPlanSourceRef: row.implementationPlanSourceRef,
    implementationPlanSummary: row.implementationPlanSummary,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
export function serializeWikiPage(
  row: WikiPageRow,
  body: string,
  revisionCount: number,
  latest: WikiRevisionRow | null = null
): SerializedWikiPage {
  return {
    ...serializeWikiPageSummary(row),
    body,
    contentFormat: latest?.contentFormat ?? 'markdown',
    content: latest?.contentJson ?? null,
    contentSchemaVersion: latest?.contentSchemaVersion ?? null,
    currentRevisionId: row.currentRevisionId,
    revisionCount,
    authorUserId: latest?.authorUserId ?? null,
    authorExecutionId: latest?.authorExecutionId ?? null,
  }
}

export function serializeWikiRevision(
  row: WikiRevisionRow
): SerializedWikiRevision {
  return {
    object: 'projects.wiki-revision',
    id: row.id,
    pageId: row.pageId,
    title: row.title,
    body: row.body,
    contentFormat: row.contentFormat,
    content: row.contentJson ?? null,
    contentSchemaVersion: row.contentSchemaVersion,
    authorUserId: row.authorUserId,
    authorExecutionId: row.authorExecutionId,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}
