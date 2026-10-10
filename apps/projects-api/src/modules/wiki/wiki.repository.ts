import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  associationRows,
  legacyAssociations,
} from './wiki.associations.repository.js'
import type { WikiPageRow, WikiRevisionRow } from './wiki.serializers.js'

type WikiTransaction = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]

export type RevisionContent = {
  contentFormat?: string
  contentJson?: unknown
  contentSchemaVersion?: number | null
}

export type PageWriteConflict = {
  status: 'conflict'
  currentRevisionId: string | null
}

export type PageWriteMissing = {
  status: 'not-found'
}

/**
 * Prisma nullable-JSON write shape: absent content omits the column (SQL
 * NULL), present content writes the JSON document.
 */
export function optionalJson(
  value: unknown
): { contentJson: Prisma.InputJsonValue } | Record<string, never> {
  if (value === undefined || value === null) return {}
  return { contentJson: value as Prisma.InputJsonValue }
}

export async function listPages(
  tenantId: string,
  projectId: string,
  options: {
    limit: number
    issueId?: string
    implementationRunId?: string
    startingAfter?: string
    parentPageId?: string | null
  }
): Promise<WikiPageRow[]> {
  const rows = await prisma.wikiPage.findMany({
    where: {
      tenantId,
      projectId,
      deletedAt: null,
      AND: [
        ...(options.issueId
          ? [
              {
                OR: [
                  { issueId: options.issueId },
                  {
                    associations: {
                      some: {
                        tenantId,
                        targetType: 'issue',
                        targetId: options.issueId,
                      },
                    },
                  },
                ],
              },
            ]
          : []),
        ...(options.implementationRunId
          ? [
              {
                OR: [
                  { implementationRunId: options.implementationRunId },
                  {
                    associations: {
                      some: {
                        tenantId,
                        targetType: 'run',
                        targetId: options.implementationRunId,
                      },
                    },
                  },
                ],
              },
            ]
          : []),
      ],
      ...(options.parentPageId !== undefined
        ? { parentPageId: options.parentPageId }
        : {}),
    },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
  return rows as WikiPageRow[]
}

export async function listAllPageLinks(
  tenantId: string,
  projectId: string
): Promise<Array<{ id: string; parentPageId: string | null }>> {
  return prisma.wikiPage.findMany({
    where: { tenantId, projectId, deletedAt: null },
    select: { id: true, parentPageId: true },
  })
}

export async function retrievePageById(
  tenantId: string,
  projectId: string,
  id: string
): Promise<WikiPageRow | null> {
  const row = await prisma.wikiPage.findFirst({
    where: { tenantId, projectId, id, deletedAt: null },
  })
  return (row ?? null) as WikiPageRow | null
}

export async function retrievePageBySlug(
  tenantId: string,
  projectId: string,
  slug: string
): Promise<WikiPageRow | null> {
  const row = await prisma.wikiPage.findFirst({
    where: { tenantId, projectId, slug, deletedAt: null },
  })
  return (row ?? null) as WikiPageRow | null
}

export async function listPagesByRun(
  tenantId: string,
  projectId: string,
  runId: string,
  kind?: string | null
): Promise<WikiPageRow[]> {
  const rows = await prisma.wikiPage.findMany({
    where: {
      tenantId,
      projectId,
      OR: [
        { implementationRunId: runId },
        {
          associations: {
            some: { tenantId, targetType: 'run', targetId: runId },
          },
        },
      ],
      deletedAt: null,
      ...(kind !== undefined ? { kind } : {}),
    },
    orderBy: { updatedAt: 'desc' },
  })
  return rows as WikiPageRow[]
}

export async function listPagesByIssue(
  tenantId: string,
  projectId: string,
  issueId: string,
  kind?: string | null
): Promise<WikiPageRow[]> {
  const rows = await prisma.wikiPage.findMany({
    where: {
      tenantId,
      projectId,
      OR: [
        { issueId },
        {
          associations: {
            some: { tenantId, targetType: 'issue', targetId: issueId },
          },
        },
      ],
      deletedAt: null,
      ...(kind !== undefined ? { kind } : {}),
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
  return rows as WikiPageRow[]
}

export async function createPage(params: {
  id: string
  tenantId: string
  projectId: string
  slug: string
  title: string
  parentPageId: string | null
  issueId: string | null
  implementationRunId: string | null
  kind: string | null
  implementationPlanStatus?: string | null
  implementationPlanSourceRef?: string | null
  implementationPlanSummary?: string | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<WikiPageRow> {
  const row = await prisma.wikiPage.create({
    data: {
      ...params,
      associations: {
        create: associationRows(
          params,
          legacyAssociations(params),
          params.createdAt
        ).map(
          ({
            pageId: _pageId,
            tenantId: _tenantId,
            projectId: _projectId,
            ...link
          }) => link
        ),
      },
    },
  })
  return row as WikiPageRow
}

export type UpdatePageParams = {
  title?: string
  parentPageId?: string | null
  issueId?: string | null
  implementationRunId?: string | null
  kind?: string | null
  implementationPlanStatus?: string | null
  implementationPlanSourceRef?: string | null
  implementationPlanSummary?: string | null
  currentRevisionId?: string | null
  updatedAt: bigint
}

async function syncPageAssociations(
  tx: WikiTransaction,
  id: string,
  previous: {
    tenantId: string
    issueId: string | null
    implementationRunId: string | null
    kind: string | null
  },
  updated: {
    id: string
    tenantId: string
    projectId: string
    issueId: string | null
    implementationRunId: string | null
    kind: string | null
  },
  params: UpdatePageParams
): Promise<void> {
  if (params.issueId === undefined && params.implementationRunId === undefined)
    return
  for (const link of legacyAssociations(previous)) {
    await tx.wikiPageAssociation.deleteMany({
      where: { pageId: id, tenantId: previous.tenantId, ...link },
    })
  }
  await tx.wikiPageAssociation.createMany({
    data: associationRows(
      updated,
      legacyAssociations(updated),
      params.updatedAt
    ),
    skipDuplicates: true,
  })
}

export async function updatePage(
  id: string,
  params: UpdatePageParams
): Promise<WikiPageRow> {
  const row = await prisma.$transaction(async (tx) => {
    const previous = await tx.wikiPage.findUniqueOrThrow({ where: { id } })
    const updated = await tx.wikiPage.update({ where: { id }, data: params })
    await syncPageAssociations(tx, id, previous, updated, params)
    return updated
  })
  return row as WikiPageRow
}

export async function softDeletePage(
  id: string,
  deletedAt: bigint
): Promise<void> {
  await prisma.wikiPage.update({
    where: { id },
    data: { deletedAt, updatedAt: deletedAt },
  })
}

export async function hardDeletePage(id: string): Promise<void> {
  await prisma.wikiPage.delete({ where: { id } })
}

export type CreateRevisionParams = {
  id: string
  tenantId: string
  pageId: string
  title: string
  body: string
  authorUserId: string | null
  authorExecutionId?: string | null
  createdAt: bigint
} & RevisionContent

type LockedPage = {
  id: string
  kind: string | null
  currentRevisionId: string | null
  implementationPlanStatus: string | null
  implementationPlanSummary: string | null
  implementationPlanSourceRef: string | null
}

/** Insert a revision plus plan numbering and advance the page pointer. */
async function insertRevision(
  tx: WikiTransaction,
  page: LockedPage,
  params: CreateRevisionParams
): Promise<WikiRevisionRow> {
  const plan = page.kind === 'implementation-plan' || page.kind === 'plan'
  const metadata =
    page.kind === 'plan'
      ? await tx.wikiPlanMetadata.findUniqueOrThrow({
          where: { pageId: page.id },
        })
      : null
  const row = await tx.wikiRevision.create({
    data: {
      id: params.id,
      tenantId: params.tenantId,
      pageId: params.pageId,
      title: params.title,
      body: params.body,
      contentFormat: params.contentFormat ?? 'markdown',
      ...optionalJson(params.contentJson),
      contentSchemaVersion: params.contentSchemaVersion ?? null,
      authorUserId: params.authorUserId,
      authorExecutionId: params.authorExecutionId ?? null,
      createdAt: params.createdAt,
      ...(plan
        ? {
            planRevisionNumber:
              (await tx.wikiRevision.count({
                where: { pageId: params.pageId },
              })) + 1,
            planStatus: metadata?.status ?? page.implementationPlanStatus,
            planSummary: metadata
              ? metadata.summary
              : page.implementationPlanSummary,
            planSourceRef: page.implementationPlanSourceRef,
          }
        : {}),
    },
  })
  await tx.wikiPage.update({
    where: { id: page.id },
    data: { currentRevisionId: row.id },
  })
  return row as WikiRevisionRow
}

export async function createRevision(
  params: CreateRevisionParams
): Promise<WikiRevisionRow> {
  const row = await prisma.$transaction(async (tx) => {
    const locked = await lockPage(tx, params.tenantId, params.pageId)
    if (!locked) throw new Error('Wiki page is missing for its revision.')
    return insertRevision(tx, locked, params)
  })
  return row
}

/** Lock a live page row for a guarded write; null when missing/deleted. */
async function lockPage(
  tx: WikiTransaction,
  tenantId: string,
  pageId: string
): Promise<LockedPage | null> {
  const rows = await tx.$queryRaw<LockedPage[]>`
    SELECT id, kind, current_revision_id AS "currentRevisionId",
      implementation_plan_status AS "implementationPlanStatus",
      implementation_plan_summary AS "implementationPlanSummary",
      implementation_plan_source_ref AS "implementationPlanSourceRef"
    FROM projects_wiki_pages
    WHERE id = ${pageId} AND tenant_id = ${tenantId} AND deleted_at IS NULL
    FOR UPDATE
  `
  return rows[0] ?? null
}

export type UpdatePageContentParams = {
  tenantId: string
  pageId: string
  expectedRevisionId: string
  page: Omit<UpdatePageParams, 'currentRevisionId'>
  revision: Omit<CreateRevisionParams, 'tenantId' | 'pageId'> | null
}

export type UpdatePageContentResult =
  | { status: 'ok'; page: WikiPageRow; revision: WikiRevisionRow | null }
  | PageWriteConflict
  | PageWriteMissing

/**
 * Guarded page write: lock, compare the concurrency token, then apply the
 * metadata update and optional revision insert atomically. Compare, update,
 * revision allocation and insert are one transaction; a mismatch returns
 * before any write, so no partial state can commit.
 */
export async function updatePageContent(
  params: UpdatePageContentParams
): Promise<UpdatePageContentResult> {
  return prisma.$transaction(async (tx) => {
    const locked = await lockPage(tx, params.tenantId, params.pageId)
    if (!locked) return { status: 'not-found' } as const
    if (locked.currentRevisionId !== params.expectedRevisionId) {
      return {
        status: 'conflict',
        currentRevisionId: locked.currentRevisionId,
      } as const
    }
    const previous = await tx.wikiPage.findUniqueOrThrow({
      where: { id: params.pageId },
    })
    const updated = await tx.wikiPage.update({
      where: { id: params.pageId },
      data: params.page,
    })
    await syncPageAssociations(
      tx,
      params.pageId,
      previous,
      updated,
      params.page
    )
    const revision = params.revision
      ? await insertRevision(tx, locked, {
          ...params.revision,
          tenantId: params.tenantId,
          pageId: params.pageId,
        })
      : null
    // insertRevision advances the pointer to its own row; align the returned
    // page projection with the committed pointer.
    const page = (
      revision ? { ...updated, currentRevisionId: revision.id } : updated
    ) as WikiPageRow
    return { status: 'ok', page, revision } as const
  })
}

export async function latestRevision(
  pageId: string
): Promise<WikiRevisionRow | null> {
  // The concurrency pointer is the source of truth for "latest": Unix-second
  // timestamps collide constantly, so timestamp/id ordering can disagree with
  // the actual write order. The ordering fallback only serves rows the
  // backfill could not reach.
  const page = await prisma.wikiPage.findUnique({
    where: { id: pageId },
    select: { currentRevisionId: true },
  })
  if (page?.currentRevisionId) {
    const row = await prisma.wikiRevision.findFirst({
      where: { pageId, id: page.currentRevisionId },
    })
    if (row) return row as WikiRevisionRow
  }
  const row = await prisma.wikiRevision.findFirst({
    where: { pageId },
    orderBy: [
      { planRevisionNumber: { sort: 'desc', nulls: 'last' } },
      { createdAt: 'desc' },
      { id: 'desc' },
    ],
  })
  return (row ?? null) as WikiRevisionRow | null
}

export async function countRevisions(pageId: string): Promise<number> {
  return prisma.wikiRevision.count({ where: { pageId } })
}

export async function listRevisions(
  pageId: string,
  options: { limit: number; startingAfter?: string }
): Promise<WikiRevisionRow[]> {
  const rows = await prisma.wikiRevision.findMany({
    where: { pageId },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [
      { planRevisionNumber: { sort: 'desc', nulls: 'last' } },
      { createdAt: 'desc' },
      { id: 'desc' },
    ],
  })
  return rows as WikiRevisionRow[]
}

export async function retrieveRevision(
  pageId: string,
  id: string
): Promise<WikiRevisionRow | null> {
  const row = await prisma.wikiRevision.findFirst({
    where: { pageId, id },
  })
  return (row ?? null) as WikiRevisionRow | null
}

/**
 * Writer handle for cross-cutting follow writes. See the matching helper
 * in the discussions repository for why this exists.
 */
export function wikiWriter(): Pick<typeof prisma, 'follower'> {
  return prisma
}
