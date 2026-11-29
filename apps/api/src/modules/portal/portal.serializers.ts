import { getPostDisplayTitle } from '@876/projects/post-display-title'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { SerializedDiscussion } from '../discussions/discussions.serializers.js'
import type { SerializedDiscussionPost } from '../discussions/discussions.serializers.js'
import type { IssueRow } from '../issues/issues.serializers.js'
import type { GoalRow } from '../work-structure/work-structure.serializers.js'
import type { AttachmentLinkRow } from './attachment-links.serializers.js'

export type PortalIssue = {
  object: 'portal.issue'
  id: string
  projectId: string
  identifier: string
  title: string
  description: string | null
  status: string
  priority: string
  goalId: string | null
  createdAt: number
  updatedAt: number
}

export type PortalGoal = {
  object: 'portal.goal'
  id: string
  projectId: string
  key: string
  name: string
  description: string | null
  status: string
  startDate: number | null
  targetDate: number | null
  completedAt: number | null
  createdAt: number
  updatedAt: number
}

export type PortalComment = {
  object: 'portal.comment'
  id: string
  issueId: string
  authorUserId: string | null
  body: string
  createdAt: number
  updatedAt: number
}

export type PortalGoalComment = {
  object: 'portal.goal-comment'
  id: string
  goalId: string
  authorUserId: string | null
  body: string
  createdAt: number
  updatedAt: number
}

export type PortalDiscussion = {
  object: 'portal.discussion'
  id: string
  projectId: string
  legacyTitle?: string | null
  locked?: boolean
  authorUserId?: string | null
  actor?: SerializedDiscussion['actor']
  title: string
  body: string
  pinned: boolean
  createdAt: number
  updatedAt: number
}

export type PortalDiscussionPost = {
  actor?: SerializedDiscussionPost['actor']
  object: 'portal.discussion-post'
  id: string
  discussionId: string
  authorUserId: string | null
  body: string
  createdAt: number
  updatedAt: number
}

export type PortalAttachment = {
  object: 'portal.attachment'
  id: string
  issueId: string | null
  goalId: string | null
  url: string
  name: string | null
  createdAt: number
}

export type PortalActivityItem = {
  object: 'portal.activity-item'
  id: string
  kind: string
  subjectType: string
  subjectId: string
  type: string
  createdAt: number
}

export type PortalGoalHours = {
  object: 'portal.goal-hours'
  goalId: string | null
  goalName: string | null
  hours: number
}

export type PortalInvoice = {
  object: 'portal.invoice'
  invoiceId: string
  status: string
  billedHours: number
  entryCount: number
}

export function serializePortalIssue(row: IssueRow): PortalIssue {
  if (!row.projectId) throw new Error('Portal issues require a project')
  return {
    object: 'portal.issue',
    id: row.id,
    projectId: row.projectId,
    identifier: row.identifier,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    goalId: row.goalId ?? null,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializePortalGoal(row: GoalRow): PortalGoal {
  return {
    object: 'portal.goal',
    id: row.id,
    projectId: row.projectId,
    key: row.key,
    name: row.name,
    description: row.description,
    status: row.status,
    startDate: nullableFromDbUnixSeconds(row.startDate),
    targetDate: nullableFromDbUnixSeconds(row.targetDate),
    completedAt: nullableFromDbUnixSeconds(row.completedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export type PortalCommentSource = {
  id: string
  issueId: string
  authorUserId: string | null
  body: string
  createdAt: bigint | number
  updatedAt: bigint | number
}

export function serializePortalComment(
  row: PortalCommentSource
): PortalComment {
  return {
    object: 'portal.comment',
    id: row.id,
    issueId: row.issueId,
    authorUserId: row.authorUserId,
    body: row.body,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export type PortalGoalCommentSource = {
  id: string
  goalId: string
  authorUserId: string | null
  body: string
  createdAt: bigint | number
  updatedAt: bigint | number
}

export function serializePortalGoalComment(
  row: PortalGoalCommentSource
): PortalGoalComment {
  return {
    object: 'portal.goal-comment',
    id: row.id,
    goalId: row.goalId,
    authorUserId: row.authorUserId,
    body: row.body,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializePortalDiscussion(
  row: SerializedDiscussion
): PortalDiscussion {
  return {
    object: 'portal.discussion',
    legacyTitle: row.title,
    locked: row.locked,
    authorUserId: row.authorUserId,
    ...(row.actor ? { actor: row.actor } : {}),
    id: row.id,
    projectId: row.projectId,
    title: getPostDisplayTitle(row),
    body: row.body,
    pinned: row.pinned,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function serializePortalDiscussionPost(
  row: SerializedDiscussionPost
): PortalDiscussionPost {
  return {
    object: 'portal.discussion-post',
    ...(row.actor ? { actor: row.actor } : {}),
    id: row.id,
    discussionId: row.discussionId,
    authorUserId: row.authorUserId,
    body: row.body,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function serializePortalAttachment(
  row: AttachmentLinkRow
): PortalAttachment {
  return {
    object: 'portal.attachment',
    id: row.id,
    issueId: row.issueId,
    goalId: row.goalId,
    url: row.url,
    name: row.name,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}
