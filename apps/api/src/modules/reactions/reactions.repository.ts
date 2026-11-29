import { prisma } from '../../db/index.js'
import type { ReactionSubjectType } from './reactions.schemas.js'
import type { ReactionRow } from './reactions.serializers.js'

/** Issue owning a live Comment, or null when the Comment is not visible. */
export async function commentIssueId(
  tenantId: string,
  commentId: string
): Promise<string | null> {
  const row = await prisma.comment.findFirst({
    where: { id: commentId, tenantId, deletedAt: null, issue: { deletedAt: null } },
    select: { issueId: true },
  })
  return row?.issueId ?? null
}

/** Owning Project ID for a non-comment reaction subject, or null if not project-scoped. */
export async function subjectProjectId(
  tenantId: string,
  subjectType: ReactionSubjectType,
  subjectId: string
): Promise<string | null> {
  switch (subjectType) {
    case 'status_update': {
      const row = await prisma.statusUpdate.findFirst({
        where: { id: subjectId, tenantId, deletedAt: null, publishedAt: { not: null } },
        select: { subjectType: true, subjectId: true },
      })
      return row?.subjectType === 'project' ? row.subjectId : null
    }
    case 'status_update_comment': {
      const row = await prisma.statusUpdateComment.findFirst({
        where: {
          id: subjectId,
          tenantId,
          deletedAt: null,
          update: { deletedAt: null, publishedAt: { not: null } },
        },
        select: { update: { select: { subjectType: true, subjectId: true } } },
      })
      return row?.update?.subjectType === 'project' ? row.update.subjectId : null
    }
    case 'discussion_post': {
      const row = await prisma.discussionPost.findFirst({
        where: { id: subjectId, tenantId, deletedAt: null, discussion: { deletedAt: null } },
        select: { discussion: { select: { projectId: true } } },
      })
      return row?.discussion?.projectId ?? null
    }
    case 'issue_comment':
      return null
  }
}

/** Tenant-scoped existence lookup mirroring each subject's read visibility. */
export async function subjectReadable(
  tenantId: string,
  subjectType: ReactionSubjectType,
  subjectId: string
): Promise<boolean> {
  switch (subjectType) {
    case 'issue_comment':
      return (
        (await prisma.comment.count({
          where: {
            id: subjectId,
            tenantId,
            deletedAt: null,
            issue: { deletedAt: null },
          },
        })) > 0
      )
    case 'status_update':
      return (
        (await prisma.statusUpdate.count({
          where: {
            id: subjectId,
            tenantId,
            deletedAt: null,
            publishedAt: { not: null },
          },
        })) > 0
      )
    case 'status_update_comment':
      return (
        (await prisma.statusUpdateComment.count({
          where: {
            id: subjectId,
            tenantId,
            deletedAt: null,
            update: { deletedAt: null, publishedAt: { not: null } },
          },
        })) > 0
      )
    case 'discussion_post':
      return (
        (await prisma.discussionPost.count({
          where: {
            id: subjectId,
            tenantId,
            deletedAt: null,
            discussion: { deletedAt: null },
          },
        })) > 0
      )
  }
}

export async function listForSubjects(
  tenantId: string,
  subjectType: ReactionSubjectType,
  subjectIds: readonly string[]
): Promise<ReactionRow[]> {
  if (subjectIds.length === 0) return []
  return prisma.reaction.findMany({
    where: { tenantId, subjectType, subjectId: { in: [...subjectIds] } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { subjectId: true, emoji: true, userId: true },
  })
}

export async function setReaction(params: {
  id: string
  tenantId: string
  subjectType: ReactionSubjectType
  subjectId: string
  emoji: string
  userId: string
  createdAt: bigint
  active: boolean | undefined
}): Promise<boolean> {
  const key = {
    tenantId: params.tenantId,
    subjectType: params.subjectType,
    subjectId: params.subjectId,
    emoji: params.emoji,
    userId: params.userId,
  }
  const existing = await prisma.reaction.findFirst({
    where: key,
    select: { id: true },
  })
  const desired = params.active ?? existing === null
  if (desired && existing === null) {
    await prisma.reaction.createMany({
      data: [
        {
          id: params.id,
          ...key,
          createdAt: params.createdAt,
        },
      ],
      skipDuplicates: true,
    })
  } else if (!desired && existing !== null) {
    await prisma.reaction.deleteMany({ where: key })
  }
  return desired
}

export async function deleteForSubjects(
  tenantId: string,
  subjectType: ReactionSubjectType,
  subjectIds: readonly string[]
): Promise<void> {
  if (subjectIds.length === 0) return
  await prisma.reaction.deleteMany({
    where: { tenantId, subjectType, subjectId: { in: [...subjectIds] } },
  })
}
