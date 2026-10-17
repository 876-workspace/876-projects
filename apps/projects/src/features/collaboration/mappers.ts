import type {
  MentionMember,
  UiActivityItem,
  UiClientGrant,
  UiDiscussion,
  UiDiscussionPost,
} from '@/types/collaboration'
import type {
  ActivityItem as ServiceActivityItem,
  ClientGrant as ServiceClientGrant,
  Discussion as ServiceDiscussion,
  DiscussionPost as ServiceDiscussionPost,
} from '@876/projects'

const KNOWN_ACTIVITY_SUBJECTS = [
  'project',
  'milestone',
  'work-item',
  'timesheet',
  'automation-run',
  'discussion',
] as const

function toSubjectType(value: string): UiActivityItem['subjectType'] {
  return (KNOWN_ACTIVITY_SUBJECTS as readonly string[]).includes(value)
    ? (value as UiActivityItem['subjectType'])
    : 'project'
}

function humanizeActivityType(type: string): string {
  return type
    .split(/[-_]/g)
    .filter((part) => part.length > 0)
    .map((part) => (part[0]?.toUpperCase() ?? '') + part.slice(1))
    .join(' ')
}

function summarizeActivity(item: ServiceActivityItem): string {
  const action = humanizeActivityType(item.type)
  if (item.fromValue !== null && item.toValue !== null)
    return `${action}: ${item.fromValue} → ${item.toValue}`
  if (item.toValue !== null) return `${action}: ${item.toValue}`
  return action
}

export function mapActivityItem(
  item: ServiceActivityItem,
  labels: Readonly<Record<string, string>>
): UiActivityItem {
  return {
    object: 'projects.activity',
    id: item.id,
    kind: item.kind,
    subjectType: toSubjectType(item.subjectType),
    subjectId: item.subjectId,
    subjectLabel: item.subjectId,
    actorLabel:
      item.actorUserId === null
        ? null
        : (labels[item.actorUserId] ?? item.actorUserId),
    summary: summarizeActivity(item),
    createdAt: item.createdAt,
  }
}

export function mapDiscussion(discussion: ServiceDiscussion): UiDiscussion {
  return {
    object: 'projects.discussion',
    id: discussion.id,
    projectId: discussion.projectId,
    title: discussion.title,
    pinned: discussion.pinned,
    locked: discussion.locked,
    clientVisible: discussion.clientVisible,
    postCount: discussion.postCount,
    lastPostAt: null,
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

/** Human-readable Plan kind. The `milestone-plan` value is one kind. */
export function planKindLabel(kind: string): string {
  if (kind === 'milestone-plan') return 'Milestone Plan'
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
