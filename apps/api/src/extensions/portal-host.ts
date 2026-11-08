import type { ProjectsError } from '../http/errors.js'
import * as attachmentLinks from '../modules/portal/attachment-links.service.js'
import * as automation from '../modules/automation/index.js'
import * as collaboration from '../modules/collaboration/index.js'
import * as comments from '../modules/comments/index.js'
import * as discussions from '../modules/discussions/index.js'
import * as issues from '../modules/issues/index.js'
import * as workStructure from '../modules/work-structure/index.js'
import { goalDetails } from '../modules/work-structure/index.js'

/**
 * Community services the hosted Client Portal reads through. Client grants and
 * portal auth/session resolution are Cloud-owned; the issue, goal, comment,
 * discussion, attachment-link, activity and notification reads and writes a
 * grant exposes stay Community-owned and are reached only through this port.
 * The shape matches `PortalHost` in the Cloud `@876/projects-portal` package.
 */
export type HostResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

type Timestamp = bigint | number

export type HostIssue = {
  id: string
  projectId: string | null
  identifier: string
  title: string
  description: string | null
  status: string
  priority: string
  goalId?: string | null
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type HostGoal = {
  id: string
  projectId: string
  key: string
  name: string
  description: string | null
  status: string
  startDate: Timestamp | null
  targetDate: Timestamp | null
  completedAt: Timestamp | null
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type HostActor = Record<string, unknown> | null

export type HostDiscussion = {
  id: string
  projectId: string
  title: string | null
  body: string
  pinned: boolean
  locked: boolean
  clientVisible: boolean
  actor?: HostActor
  authorUserId: string | null
  createdAt: number
  updatedAt: number
}

export type HostDiscussionPost = {
  id: string
  discussionId: string
  actor?: HostActor
  authorUserId: string | null
  body: string
  createdAt: number
  updatedAt: number
}

export type HostIssueComment = {
  id: string
  issueId: string
  authorUserId: string | null
  body: string
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type HostGoalComment = {
  id: string
  goalId: string
  authorUserId: string | null
  body: string
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type HostAttachmentLink = {
  id: string
  tenantId: string
  projectId: string
  issueId: string | null
  goalId: string | null
  url: string
  name: string | null
  clientVisible: boolean
  createdBy: string | null
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type HostActivityItem = {
  id: string
  kind: string
  subjectType: string
  subjectId: string
  type: string
  createdAt: number
}

type ListQuery = { limit?: number; starting_after?: string }
type Page<T> = { items: T[]; hasMore: boolean }

export type PortalHost = {
  issues: {
    listVisibleIssues(
      organizationId: string,
      projectId: string,
      query: ListQuery
    ): Promise<HostResult<Page<HostIssue>>>
    retrieveVisibleIssue(
      organizationId: string,
      projectId: string,
      issueRef: string
    ): Promise<HostResult<HostIssue>>
  }
  workStructure: {
    listVisibleGoals(
      organizationId: string,
      projectId: string,
      query: ListQuery
    ): Promise<HostResult<HostGoal[]>>
    retrieveVisibleGoal(
      organizationId: string,
      projectId: string,
      goalId: string
    ): Promise<HostResult<HostGoal>>
  }
  goalDetails: {
    listVisibleGoalComments(
      organizationId: string,
      goalId: string
    ): Promise<HostResult<HostGoalComment[]>>
    createComment(
      organizationId: string,
      goalId: string,
      body: { body: string; authorUserId: string }
    ): Promise<HostResult<HostGoalComment>>
    setGoalCommentVisibility(
      organizationId: string,
      goalId: string,
      commentId: string,
      clientVisible: boolean
    ): Promise<HostResult<unknown>>
  }
  comments: {
    listVisibleComments(
      organizationId: string,
      issueIdentifier: string
    ): Promise<HostResult<HostIssueComment[]>>
    create(
      organizationId: string,
      issueIdentifier: string,
      body: { body: string; authorUserId: string }
    ): Promise<HostResult<HostIssueComment>>
    setCommentVisibility(
      organizationId: string,
      issueIdentifier: string,
      commentId: string,
      clientVisible: boolean
    ): Promise<HostResult<unknown>>
  }
  discussions: {
    listDiscussions(
      organizationId: string,
      projectId: string,
      query: ListQuery,
      clientVisibleOnly: boolean
    ): Promise<HostResult<Page<HostDiscussion>>>
    retrieveDiscussion(
      organizationId: string,
      projectId: string,
      discussionId: string
    ): Promise<HostResult<HostDiscussion>>
    listPosts(
      organizationId: string,
      projectId: string,
      discussionId: string,
      query: ListQuery
    ): Promise<HostResult<Page<HostDiscussionPost>>>
    createPost(
      organizationId: string,
      projectId: string,
      discussionId: string,
      body: { body: string; requestId?: string; authorUserId: string }
    ): Promise<HostResult<HostDiscussionPost>>
  }
  attachments: {
    listAttachmentLinks(
      organizationId: string,
      projectId: string,
      query: ListQuery
    ): Promise<HostResult<Page<HostAttachmentLink>>>
  }
  collaboration: {
    listActivityForScope(
      tenantId: string,
      projectId: string | undefined,
      query: { limit?: number; cursor?: string }
    ): Promise<
      HostResult<{
        items: HostActivityItem[]
        nextCursor: string | null
        hasMore: boolean
      }>
    >
  }
  automation: {
    createNotificationRecord(
      tenantId: string,
      input: {
        userId: string
        kind: string
        title: string
        subjectType?: string | null
        subjectId?: string | null
      }
    ): Promise<unknown>
  }
}

/** The Community implementation of the portal host port. */
export function createPortalHost(): PortalHost {
  return {
    issues: {
      listVisibleIssues: (org, project, query) =>
        issues.listVisibleIssues(org, project, query),
      retrieveVisibleIssue: (org, project, ref) =>
        issues.retrieveVisibleIssue(org, project, ref),
    },
    workStructure: {
      listVisibleGoals: (org, project, query) =>
        workStructure.listVisibleGoals(org, project, query),
      retrieveVisibleGoal: (org, project, goalId) =>
        workStructure.retrieveVisibleGoal(org, project, goalId),
    },
    goalDetails: {
      listVisibleGoalComments: (org, goalId) =>
        goalDetails.listVisibleGoalComments(org, goalId),
      createComment: (org, goalId, body) =>
        goalDetails.createComment(org, goalId, body),
      setGoalCommentVisibility: (org, goalId, commentId, visible) =>
        goalDetails.setGoalCommentVisibility(org, goalId, commentId, visible),
    },
    comments: {
      listVisibleComments: (org, issue) =>
        comments.listVisibleComments(org, issue),
      create: (org, issue, body) => comments.create(org, issue, body),
      setCommentVisibility: (org, issue, commentId, visible) =>
        comments.setCommentVisibility(org, issue, commentId, visible),
    },
    discussions: {
      listDiscussions: (org, project, query, clientVisibleOnly) =>
        discussions.listDiscussions(org, project, query, clientVisibleOnly),
      retrieveDiscussion: (org, project, id) =>
        discussions.retrieveDiscussion(org, project, id),
      listPosts: (org, project, id, query) =>
        discussions.listPosts(org, project, id, query),
      createPost: (org, project, id, body) =>
        discussions.createPost(org, project, id, body),
    },
    attachments: {
      listAttachmentLinks: (org, project, query) =>
        attachmentLinks.listAttachmentLinks(org, project, query),
    },
    collaboration: {
      listActivityForScope: (tenantId, project, query) =>
        collaboration.listActivityForScope(tenantId, project, query),
    },
    automation: {
      createNotificationRecord: (tenantId, input) =>
        automation.createNotificationRecord(tenantId, input),
    },
  }
}
