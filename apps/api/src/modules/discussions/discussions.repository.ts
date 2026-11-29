import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type {
  DiscussionPostRow,
  DiscussionRow,
} from './discussions.serializers.js'

export async function listIssueDiscussions(
  tenantId: string,
  projectId: string,
  issueId: string
) {
  return prisma.discussion.findMany({
    where: {
      tenantId,
      projectId,
      deletedAt: null,
      issueLinks: { some: { tenantId, issueId } },
    },
    select: { id: true, title: true, body: true, updatedAt: true },
    orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    take: 51,
  })
}

export async function setIssueLink(
  tenantId: string,
  discussionId: string,
  issueId: string,
  linked: boolean
) {
  if (linked)
    await prisma.discussionIssueLink.upsert({
      where: { discussionId_issueId: { discussionId, issueId } },
      create: { tenantId, discussionId, issueId },
      update: {},
    })
  else
    await prisma.discussionIssueLink.deleteMany({
      where: { tenantId, discussionId, issueId },
    })
}

/**
 * Nullable-JSON write shape: absent content writes SQL NULL so a Markdown
 * write always clears any prior rich payload instead of leaving residue.
 */
function jsonValue(value: unknown): Prisma.InputJsonValue {
  return (value ?? Prisma.DbNull) as Prisma.InputJsonValue
}

export async function listDiscussions(
  tenantId: string,
  projectId: string,
  options: {
    limit: number
    startingAfter?: string
    includeDeleted: boolean
    issueId?: string
    clientVisibleOnly?: boolean
  }
): Promise<DiscussionRow[]> {
  const rows = await prisma.discussion.findMany({
    where: {
      tenantId,
      projectId,
      ...(options.includeDeleted ? {} : { deletedAt: null }),
      ...(options.clientVisibleOnly ? { clientVisible: true } : {}),
      ...(options.issueId
        ? { issueLinks: { some: { tenantId, issueId: options.issueId } } }
        : {}),
    },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
  })
  return rows as DiscussionRow[]
}

export async function retrieveDiscussion(
  tenantId: string,
  projectId: string,
  id: string
): Promise<DiscussionRow | null> {
  const row = await prisma.discussion.findFirst({
    where: { tenantId, projectId, id, deletedAt: null },
  })
  return (row ?? null) as DiscussionRow | null
}

export async function createDiscussion(params: {
  id: string
  tenantId: string
  projectId: string
  title: string | null
  requestKey?: string
  actor?: Prisma.InputJsonValue
  body: string
  pinned: boolean
  authorUserId: string | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<DiscussionRow> {
  try {
    return (await prisma.discussion.create({
      data: params,
    })) as unknown as DiscussionRow
  } catch (error) {
    if (
      !params.requestKey ||
      !(error instanceof Prisma.PrismaClientKnownRequestError) ||
      error.code !== 'P2002'
    )
      throw error
    const existing = await prisma.discussion.findUnique({
      where: { requestKey: params.requestKey },
    })
    if (!existing) throw error
    return { ...existing, replayed: true } as unknown as DiscussionRow
  }
}

export async function updateDiscussion(
  id: string,
  params: {
    title?: string
    body?: string
    pinned?: boolean
    locked?: boolean
    updatedAt: bigint
  }
): Promise<DiscussionRow> {
  const row = await prisma.discussion.update({ where: { id }, data: params })
  return row as DiscussionRow
}

export async function setDiscussionVisibility(
  id: string,
  clientVisible: boolean,
  updatedAt: bigint
): Promise<DiscussionRow> {
  const row = await prisma.discussion.update({
    where: { id },
    data: { clientVisible, updatedAt },
  })
  return row as DiscussionRow
}

export async function softDeleteDiscussion(
  id: string,
  deletedAt: bigint
): Promise<void> {
  await prisma.discussion.update({
    where: { id },
    data: { deletedAt, updatedAt: deletedAt },
  })
}

export async function hardDeleteDiscussion(id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const posts = await tx.discussionPost.findMany({
      where: { discussionId: id },
      select: { id: true, tenantId: true },
    })
    if (posts.length > 0)
      await tx.reaction.deleteMany({
        where: {
          tenantId: posts[0].tenantId,
          subjectType: 'discussion_post',
          subjectId: { in: posts.map((post) => post.id) },
        },
      })
    await tx.discussion.delete({ where: { id } })
  })
}

export async function countPosts(discussionId: string): Promise<number> {
  return prisma.discussionPost.count({
    where: { discussionId, deletedAt: null },
  })
}

export async function listPosts(
  discussionId: string,
  options: { limit: number; startingAfter?: string }
): Promise<DiscussionPostRow[]> {
  const rows = await prisma.discussionPost.findMany({
    where: { discussionId, deletedAt: null },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as DiscussionPostRow[]
}

export async function listVisiblePosts(
  tenantId: string,
  discussionId: string,
  options: { limit: number; startingAfter?: string }
): Promise<DiscussionPostRow[]> {
  const rows = await prisma.discussionPost.findMany({
    where: { tenantId, discussionId, deletedAt: null },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as DiscussionPostRow[]
}

export async function retrievePost(
  discussionId: string,
  id: string
): Promise<DiscussionPostRow | null> {
  const row = await prisma.discussionPost.findFirst({
    where: { discussionId, id, deletedAt: null },
  })
  return (row ?? null) as DiscussionPostRow | null
}

export async function createPost(params: {
  id: string
  tenantId: string
  discussionId: string
  authorUserId: string | null
  requestKey?: string
  actor?: Prisma.InputJsonValue
  body: string
  contentFormat: string
  contentJson?: unknown
  contentSchemaVersion?: number | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<DiscussionPostRow> {
  try {
    const row = await prisma.discussionPost.create({
      data: { ...params, contentJson: jsonValue(params.contentJson) },
    })
    return row as unknown as DiscussionPostRow
  } catch (error) {
    if (
      !params.requestKey ||
      !(error instanceof Prisma.PrismaClientKnownRequestError) ||
      error.code !== 'P2002'
    )
      throw error
    const existing = await prisma.discussionPost.findUnique({
      where: { requestKey: params.requestKey },
    })
    if (!existing) throw error
    return { ...existing, replayed: true } as unknown as DiscussionPostRow
  }
}

export async function updatePost(
  id: string,
  params: {
    body: string
    contentFormat: string
    contentJson?: unknown
    contentSchemaVersion?: number | null
    updatedAt: bigint
  }
): Promise<DiscussionPostRow> {
  const row = await prisma.discussionPost.update({
    where: { id },
    data: {
      body: params.body,
      contentFormat: params.contentFormat,
      contentJson: jsonValue(params.contentJson),
      contentSchemaVersion: params.contentSchemaVersion,
      updatedAt: params.updatedAt,
    },
  })
  return row as DiscussionPostRow
}

export async function recordPostEdit(params: {
  id: string
  tenantId: string
  postId: string
  body: string
  contentFormat: string
  contentJson?: unknown
  contentSchemaVersion?: number | null
  editedBy: string | null
  createdAt: bigint
}): Promise<void> {
  await prisma.discussionPostEdit.create({
    data: {
      id: params.id,
      tenantId: params.tenantId,
      postId: params.postId,
      body: params.body,
      contentFormat: params.contentFormat,
      contentJson: jsonValue(params.contentJson),
      contentSchemaVersion: params.contentSchemaVersion,
      editedBy: params.editedBy,
      createdAt: params.createdAt,
    },
  })
}

export async function countPostEdits(postId: string): Promise<number> {
  return prisma.discussionPostEdit.count({ where: { postId } })
}

export async function listPostEdits(postId: string): Promise<
  Array<{
    id: string
    tenantId: string
    postId: string
    body: string
    contentFormat: string
    contentJson: unknown
    contentSchemaVersion: number | null
    editedBy: string | null
    createdAt: bigint
  }>
> {
  return prisma.discussionPostEdit.findMany({
    where: { postId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
}

export async function softDeletePost(
  id: string,
  deletedAt: bigint
): Promise<void> {
  await prisma.discussionPost.update({
    where: { id },
    data: { deletedAt, updatedAt: deletedAt },
  })
}

export async function hardDeletePost(id: string): Promise<void> {
  await prisma.discussionPost.delete({ where: { id } })
}

/**
 * Writer handle for cross-cutting follow writes. The collaboration module
 * owns the followers table; this handle lets its public `ensureFollows`
 * write in the caller's logical transaction without this module importing
 * another module's repository.
 */
export function discussionWriter(): Pick<typeof prisma, 'follower'> {
  return prisma
}

/** One grouped query for the entire page; deleted replies never count. */
export async function replyMetadata(ids: string[]) {
  const rows = await prisma.discussionPost.groupBy({
    by: ['discussionId'],
    where: { discussionId: { in: ids }, deletedAt: null },
    _count: { id: true },
    _max: { createdAt: true },
  })
  return new Map(
    rows.map((row) => [
      row.discussionId,
      {
        count: row._count.id,
        lastReplyAt:
          row._max.createdAt === null ? null : Number(row._max.createdAt),
      },
    ])
  )
}

export async function postEditCounts(ids: string[]) {
  const rows = await prisma.discussionPostEdit.groupBy({
    by: ['postId'],
    where: { postId: { in: ids } },
    _count: { id: true },
  })
  return new Map(rows.map((row) => [row.postId, row._count.id]))
}

export async function acceptedReply(
  requestKey: string
): Promise<DiscussionPostRow | null> {
  return (await prisma.discussionPost.findUnique({
    where: { requestKey },
  })) as unknown as DiscussionPostRow | null
}
