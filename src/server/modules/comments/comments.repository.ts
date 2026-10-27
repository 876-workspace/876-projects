import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { CommentRow } from './comments.serializers.js'

/**
 * Nullable-JSON write shape: absent content writes SQL NULL so a Markdown
 * write always clears any prior rich payload instead of leaving residue.
 */
function jsonValue(value: unknown): Prisma.InputJsonValue {
  return (value ?? Prisma.DbNull) as Prisma.InputJsonValue
}

export type ListCommentsOptions = {
  order?: 'oldest' | 'newest'
  limit: number
  startingAfter?: string
  endingBefore?: string
}

export async function list(
  issueId: string,
  options: ListCommentsOptions
): Promise<CommentRow[]> {
  const cursorId = options.startingAfter ?? options.endingBefore

  const rows = await prisma.comment.findMany({
    where: { issueId, deletedAt: null },
    cursor: cursorId ? { id: cursorId } : undefined,
    skip: cursorId ? 1 : 0,
    take: options.endingBefore ? -(options.limit + 1) : options.limit + 1,
    orderBy: [
      { createdAt: options.order === 'newest' ? 'desc' : 'asc' },
      { id: options.order === 'newest' ? 'desc' : 'asc' },
    ],
  })

  return rows as CommentRow[]
}

export async function count(issueId: string): Promise<number> {
  return prisma.comment.count({
    where: { issueId, deletedAt: null },
  })
}

export async function retrieve(
  issueId: string,
  id: string
): Promise<CommentRow | null> {
  const row = await prisma.comment.findFirst({
    where: { issueId, id, deletedAt: null },
  })

  return row as CommentRow | null
}

export async function retrieveById(
  tenantId: string,
  id: string
): Promise<CommentRow | null> {
  const row = await prisma.comment.findFirst({
    where: { tenantId, id, deletedAt: null },
  })

  return row as CommentRow | null
}

export async function create(params: {
  id: string
  tenantId: string
  issueId: string
  authorUserId?: string | null
  actorType?: string | null
  actorId?: string | null
  body: string
  contentFormat: string
  contentJson?: unknown
  contentSchemaVersion?: number | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<CommentRow> {
  const row = await prisma.comment.create({
    data: {
      id: params.id,
      tenantId: params.tenantId,
      issueId: params.issueId,
      authorUserId: params.authorUserId,
      actorType: params.actorType,
      actorId: params.actorId,
      body: params.body,
      contentFormat: params.contentFormat,
      contentJson: jsonValue(params.contentJson),
      contentSchemaVersion: params.contentSchemaVersion,
      createdAt: params.createdAt,
      updatedAt: params.updatedAt,
    },
  })

  return row as CommentRow
}

export async function update(
  id: string,
  params: {
    body: string
    contentFormat: string
    contentJson?: unknown
    contentSchemaVersion?: number | null
    updatedAt: bigint
  }
): Promise<CommentRow> {
  const row = await prisma.comment.update({
    where: { id },
    data: {
      body: params.body,
      contentFormat: params.contentFormat,
      contentJson: jsonValue(params.contentJson),
      contentSchemaVersion: params.contentSchemaVersion,
      updatedAt: params.updatedAt,
    },
  })

  return row as CommentRow
}

export async function softDelete(
  id: string,
  deletedAt: bigint
): Promise<CommentRow> {
  const row = await prisma.comment.update({
    where: { id },
    data: { deletedAt, updatedAt: deletedAt },
  })

  return row as CommentRow
}

export async function hardDelete(id: string): Promise<void> {
  await prisma.comment.delete({
    where: { id },
  })
}

export async function setCommentVisibility(
  id: string,
  clientVisible: boolean,
  updatedAt: bigint
): Promise<CommentRow> {
  const row = await prisma.comment.update({
    where: { id },
    data: { clientVisible, updatedAt },
  })
  return row as CommentRow
}
