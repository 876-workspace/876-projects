import { SAVED_VIEW_SUBJECT_TYPES } from '@876/projects/contracts'

import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

export type Tx = Prisma.TransactionClient

export function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(fn)
}

/** Serialises Update writes per subject so "latest" is well defined. */
export async function lockSubject(
  tx: Tx,
  tenantId: string,
  subjectType: string,
  subjectId: string
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`status-update:${tenantId}:${subjectType}:${subjectId}`}))`
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  )
}

function jsonValue(value: unknown) {
  return value === null || value === undefined
    ? Prisma.DbNull
    : (value as Prisma.InputJsonValue)
}

// ---- Status updates ----

export type CreateStatusUpdateRow = {
  id: string
  tenantId: string
  subjectType: string
  subjectId: string
  health: string
  body: string
  contentFormat: string
  contentJson: unknown
  contentSchemaVersion: number | null
  source: string
  actor: unknown
  authorUserId: string | null
  authorExecutionId: string | null
  progress: unknown
  requestKey: string | null
  publishedAt: bigint | null
  publishedByUserId: string | null
  createdAt: bigint
}

export function createStatusUpdate(tx: Tx, row: CreateStatusUpdateRow) {
  return tx.statusUpdate.create({
    data: {
      ...row,
      contentJson: jsonValue(row.contentJson),
      actor: jsonValue(row.actor),
      progress: jsonValue(row.progress),
      updatedAt: row.createdAt,
    },
  })
}

export function findStatusUpdateByRequestKey(requestKey: string) {
  return prisma.statusUpdate.findUnique({ where: { requestKey } })
}

export function retrieveStatusUpdate(
  client: Tx | typeof prisma,
  tenantId: string,
  subjectType: string,
  subjectId: string,
  id: string
) {
  return client.statusUpdate.findFirst({
    where: { id, tenantId, subjectType, subjectId, deletedAt: null },
  })
}

export function findStatusUpdate(
  tenantId: string,
  subjectType: string,
  subjectId: string,
  id: string
) {
  return retrieveStatusUpdate(prisma, tenantId, subjectType, subjectId, id)
}

export function latestStatusUpdate(
  client: Tx | typeof prisma,
  tenantId: string,
  subjectType: string,
  subjectId: string
) {
  return client.statusUpdate.findFirst({
    where: {
      tenantId,
      subjectType,
      subjectId,
      deletedAt: null,
      publishedAt: { not: null },
    },
    orderBy: [{ publishedAt: 'desc' }, { ordinal: 'desc' }],
  })
}

/**
 * The newest published, live Update health per subject, for many subjects in
 * one query per 1000 ids. Subjects without one are absent from the map.
 */
export async function latestPublishedHealthMany(
  tenantId: string,
  subjectType: string,
  subjectIds: readonly string[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  const unique = [...new Set(subjectIds)]
  for (let start = 0; start < unique.length; start += 1000) {
    const ids = unique.slice(start, start + 1000)
    const rows = await prisma.$queryRaw<
      { subject_id: string; health: string }[]
    >`
      SELECT DISTINCT ON (subject_id) subject_id, health
      FROM projects_status_updates
      WHERE tenant_id = ${tenantId}
        AND subject_type = ${subjectType}
        AND subject_id = ANY(${ids}::text[])
        AND deleted_at IS NULL
        AND published_at IS NOT NULL
      ORDER BY subject_id, published_at DESC, ordinal DESC`
    for (const row of rows) result.set(row.subject_id, row.health)
  }
  return result
}

/**
 * The newest published, live Update time per subject, in one grouped query per
 * 1000 ids. Subjects without one are absent from the map.
 */
export async function latestPublishedAtMany(
  tenantId: string,
  subjectType: string,
  subjectIds: readonly string[]
): Promise<Map<string, number>> {
  const result = new Map<string, number>()
  const unique = [...new Set(subjectIds)]
  for (let start = 0; start < unique.length; start += 1000) {
    const ids = unique.slice(start, start + 1000)
    const rows = await prisma.$queryRaw<
      { subject_id: string; published_at: bigint }[]
    >`
      SELECT subject_id, MAX(published_at) AS published_at
      FROM projects_status_updates
      WHERE tenant_id = ${tenantId}
        AND subject_type = ${subjectType}
        AND subject_id = ANY(${ids}::text[])
        AND deleted_at IS NULL
        AND published_at IS NOT NULL
      GROUP BY subject_id`
    for (const row of rows) result.set(row.subject_id, Number(row.published_at))
  }
  return result
}

export function listStatusUpdates(
  tenantId: string,
  subjectType: string,
  subjectId: string,
  options: { limit: number; startingAfter?: string; drafts?: boolean }
) {
  return prisma.statusUpdate.findMany({
    where: {
      tenantId,
      subjectType,
      subjectId,
      deletedAt: null,
      publishedAt: options.drafts ? null : { not: null },
    },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: { ordinal: 'desc' },
  })
}

/** Never touches `progress`: the snapshot is immutable after posting. */
export function editStatusUpdate(
  tx: Tx,
  id: string,
  data: {
    health?: string
    body?: string
    contentFormat?: string
    contentJson?: unknown
    contentSchemaVersion?: number | null
    editedAt: bigint
  }
) {
  const { contentJson, ...rest } = data
  return tx.statusUpdate.update({
    where: { id },
    data: {
      ...rest,
      ...(contentJson !== undefined
        ? { contentJson: jsonValue(contentJson) }
        : {}),
      revision: { increment: 1 },
      updatedAt: data.editedAt,
    },
  })
}

export async function publishStatusUpdate(
  tx: Tx,
  id: string,
  data: {
    publishedAt: bigint
    publishedByUserId: string | null
    progress: unknown
  }
) {
  // Draft insertion order is not publication order. Allocate a fresh
  // ordinal on publication while the caller holds the subject lock.
  const [sequence] = await tx.$queryRaw<Array<{ ordinal: bigint }>>`
    SELECT nextval(pg_get_serial_sequence('projects_status_updates', 'ordinal')) AS ordinal
  `
  if (!sequence) throw new Error('Status Update publication sequence was not available.')
  return tx.statusUpdate.update({
    where: { id },
    data: {
      ordinal: sequence.ordinal,
      publishedAt: data.publishedAt,
      publishedByUserId: data.publishedByUserId,
      progress: jsonValue(data.progress),
      updatedAt: data.publishedAt,
    },
  })
}

export function softDeleteStatusUpdate(tx: Tx, id: string, deletedAt: bigint) {
  return tx.statusUpdate.update({
    where: { id },
    data: { deletedAt, updatedAt: deletedAt },
  })
}

// ---- Status update comments ----

export function createStatusUpdateComment(row: {
  id: string
  tenantId: string
  updateId: string
  body: string
  contentFormat: string
  contentJson: unknown
  contentSchemaVersion: number | null
  actor: unknown
  authorUserId: string | null
  requestKey: string | null
  createdAt: bigint
}) {
  return prisma.statusUpdateComment.create({
    data: {
      ...row,
      contentJson: jsonValue(row.contentJson),
      actor: jsonValue(row.actor),
      updatedAt: row.createdAt,
    },
  })
}

export function findStatusUpdateCommentByRequestKey(requestKey: string) {
  return prisma.statusUpdateComment.findUnique({ where: { requestKey } })
}

export function listStatusUpdateComments(
  tenantId: string,
  updateId: string,
  options: { limit: number; startingAfter?: string }
) {
  return prisma.statusUpdateComment.findMany({
    where: { tenantId, updateId, deletedAt: null },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
}

export function retrieveStatusUpdateComment(
  tenantId: string,
  updateId: string,
  id: string
) {
  return prisma.statusUpdateComment.findFirst({
    where: { id, tenantId, updateId, deletedAt: null },
  })
}

export function softDeleteStatusUpdateComment(id: string, deletedAt: bigint) {
  return prisma.statusUpdateComment.update({
    where: { id },
    data: { deletedAt, updatedAt: deletedAt },
  })
}

// ---- Resource pins ----

export function listResourcePins(
  tenantId: string,
  subjectType: string,
  subjectId: string
) {
  return prisma.resourcePin.findMany({
    where: { tenantId, subjectType, subjectId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    take: 200,
  })
}

export function createResourcePin(row: {
  id: string
  tenantId: string
  subjectType: string
  subjectId: string
  kind: string
  targetType: string | null
  targetId: string | null
  url: string | null
  title: string
  position: number
  actor: unknown
  createdByUserId: string | null
  createdAt: bigint
}) {
  return prisma.resourcePin.create({
    data: { ...row, actor: jsonValue(row.actor), updatedAt: row.createdAt },
  })
}

export function retrieveResourcePin(
  tenantId: string,
  subjectType: string,
  subjectId: string,
  id: string
) {
  return prisma.resourcePin.findFirst({
    where: { id, tenantId, subjectType, subjectId },
  })
}

export function updateResourcePin(
  id: string,
  data: { title?: string; position?: number; updatedAt: bigint }
) {
  return prisma.resourcePin.update({ where: { id }, data })
}

export function deleteResourcePin(id: string) {
  return prisma.resourcePin.delete({ where: { id } })
}

// ---- Saved views ----

export function listSavedViews(
  tenantId: string,
  viewerUserId: string | null,
  filter: { subjectType?: string; scopeType?: string; scopeId?: string }
) {
  return prisma.savedView.findMany({
    where: {
      tenantId,
      ...filter,
      // Rows of lists that moved to list views would otherwise fill the page.
      subjectType: filter.subjectType ?? { in: [...SAVED_VIEW_SUBJECT_TYPES] },
      OR: [
        { visibility: 'shared' },
        ...(viewerUserId ? [{ ownerUserId: viewerUserId }] : []),
      ],
    },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    take: 200,
  })
}

export function createSavedView(row: {
  id: string
  tenantId: string
  subjectType: string
  scopeType: string
  scopeId: string | null
  name: string
  description: string | null
  filters: unknown
  display: unknown
  position: number
  visibility: string
  ownerUserId: string
  createdAt: bigint
}) {
  return prisma.savedView.create({
    data: {
      ...row,
      filters: row.filters as Prisma.InputJsonValue,
      display: row.display as Prisma.InputJsonValue,
      updatedAt: row.createdAt,
    },
  })
}

/** Next free tail position among the views sharing a scope. */
export async function nextSavedViewPosition(scope: {
  tenantId: string
  subjectType: string
  scopeType: string
  scopeId: string | null
}) {
  const max = await prisma.savedView.aggregate({
    where: scope,
    _max: { position: true },
  })
  return max._max.position === null || max._max.position === undefined
    ? 0
    : max._max.position + 1
}

/**
 * Moves one view to a 0-based index within the views the viewer can see in the
 * same scope and renumbers that whole list to 0..n-1, so neighbours shift and
 * positions stay distinct. Runs in one transaction.
 */
export function moveSavedView(
  view: {
    id: string
    tenantId: string
    subjectType: string
    scopeType: string
    scopeId: string | null
  },
  viewerUserId: string | null,
  index: number,
  updatedAt: bigint
) {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.savedView.findMany({
      where: {
        tenantId: view.tenantId,
        subjectType: view.subjectType,
        scopeType: view.scopeType,
        scopeId: view.scopeId,
        OR: [
          { visibility: 'shared' },
          ...(viewerUserId ? [{ ownerUserId: viewerUserId }] : []),
        ],
      },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, position: true },
    })
    const ordered = rows.filter((row) => row.id !== view.id)
    ordered.splice(Math.min(Math.max(index, 0), ordered.length), 0, {
      id: view.id,
      position: -1,
    })
    for (const [position, row] of ordered.entries()) {
      if (row.position !== position)
        await tx.savedView.update({
          where: { id: row.id },
          data: { position, ...(row.id === view.id ? { updatedAt } : {}) },
        })
    }
  })
}

export function retrieveSavedView(tenantId: string, id: string) {
  return prisma.savedView.findFirst({ where: { id, tenantId } })
}

export function updateSavedView(
  id: string,
  data: {
    name?: string
    description?: string | null
    filters?: unknown
    display?: unknown
    position?: number
    visibility?: string
    updatedAt: bigint
  }
) {
  const { filters, display, ...rest } = data
  return prisma.savedView.update({
    where: { id },
    data: {
      ...rest,
      ...(filters !== undefined
        ? { filters: filters as Prisma.InputJsonValue }
        : {}),
      ...(display !== undefined
        ? { display: display as Prisma.InputJsonValue }
        : {}),
    },
  })
}

export function deleteSavedView(id: string) {
  return prisma.savedView.delete({ where: { id } })
}

// ---- Subject cleanup ----

export async function statusUpdateReactionTargets(
  tenantId: string,
  where: { subjectType: string; subjectId: string } | { updateId: string }
) {
  const updateIds =
    'updateId' in where
      ? [where.updateId]
      : (
          await prisma.statusUpdate.findMany({
            where: { tenantId, ...where },
            select: { id: true },
          })
        ).map((row) => row.id)
  const comments = await prisma.statusUpdateComment.findMany({
    where: { tenantId, updateId: { in: updateIds } },
    select: { id: true },
  })
  return { updateIds, commentIds: comments.map((row) => row.id) }
}

export async function deleteSubjectRows(
  tenantId: string,
  subjectType: string,
  subjectId: string
) {
  await prisma.$transaction([
    // Comments cascade from their Update.
    prisma.statusUpdate.deleteMany({
      where: { tenantId, subjectType, subjectId },
    }),
    prisma.resourcePin.deleteMany({
      where: { tenantId, subjectType, subjectId },
    }),
    prisma.savedView.deleteMany({
      where: { tenantId, scopeType: subjectType, scopeId: subjectId },
    }),
    ...(subjectType === 'project'
      ? [
          prisma.projectsListView.deleteMany({
            where: { tenantId, projectId: subjectId },
          }),
        ]
      : []),
  ])
}
