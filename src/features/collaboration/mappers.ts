import { getPostDisplayTitle } from '@876/projects/post-display-title'
import type {
  MentionMember,
  UiClientGrant,
  UiDiscussion,
  UiDiscussionPost,
} from '@/types/collaboration'
import type {
  ClientGrant as ServiceClientGrant,
  Discussion as ServiceDiscussion,
  DiscussionPost as ServiceDiscussionPost,
} from '@876/projects'

export function mapDiscussion(discussion: ServiceDiscussion): UiDiscussion {
  return {
    object: 'projects.discussion',
    id: discussion.id,
    projectId: discussion.projectId,
    title: getPostDisplayTitle(discussion),
    pinned: discussion.pinned,
    locked: discussion.locked,
    clientVisible: discussion.clientVisible,
    postCount: discussion.postCount,
    lastPostAt: discussion.lastReplyAt ?? null,
    createdAt: discussion.createdAt,
  }
}

export function mapDiscussionPost(
  post: ServiceDiscussionPost,
  labels: Readonly<Record<string, string>>
): UiDiscussionPost {
  const rich = post.contentFormat === 'richdoc'
  return {
    object: 'projects.discussion-post',
    id: post.id,
    authorLabel:
      post.authorUserId === null
        ? 'Unknown'
        : (labels[post.authorUserId] ?? post.authorUserId),
    bodyMarkdown: post.body,
    contentFormat: rich ? 'richdoc' : 'markdown',
    ...(rich && post.content !== undefined ? { content: post.content } : {}),
    editedAt: post.editCount > 0 ? post.updatedAt : null,
    createdAt: post.createdAt,
  }
}

export function mapMentionMembers(
  labels: Readonly<Record<string, string>>
): MentionMember[] {
  return Object.entries(labels).map(([userId, label]) => ({ userId, label }))
}

/** Human-readable Plan kind. The `goal-plan` value is one kind. */
export function planKindLabel(kind: string): string {
  if (kind === 'goal-plan') return 'Goal Plan'
  return kind
}

export function mapClientGrant(
  grant: ServiceClientGrant,
  labels: Readonly<Record<string, string>>
): UiClientGrant {
  return {
    object: 'projects.client-grant',
    id: grant.id,
    projectId: grant.projectId,
    userLabel: labels[grant.userId] ?? grant.userId,
    invitedAt: grant.createdAt,
    revokedAt: grant.revokedAt,
  }
}
