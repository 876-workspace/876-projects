import type { ProjectsError } from '../http/errors.js'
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

/**
 * The Community implementation of the portal host port. Each call imports its
 * service, so that mounting extensions does not load those modules.
 */
export function createPortalHost(): PortalHost {
  return {
    issues: {
      listVisibleIssues: async (org, project, query) =>
        (await issues()).listVisibleIssues(org, project, query),
      retrieveVisibleIssue: async (org, project, ref) =>
        (await issues()).retrieveVisibleIssue(org, project, ref),
    },
    workStructure: {
      listVisibleGoals: async (org, project, query) =>
        (await workStructure()).listVisibleGoals(org, project, query),
      retrieveVisibleGoal: async (org, project, goalId) =>
        (await workStructure()).retrieveVisibleGoal(org, project, goalId),
    },
    goalDetails: {
      listVisibleGoalComments: async (org, goalId) =>
        (await workStructure()).goalDetails.listVisibleGoalComments(
          org,
          goalId
        ),
      createComment: async (org, goalId, body) =>
        (await workStructure()).goalDetails.createComment(org, goalId, body),
      setGoalCommentVisibility: async (org, goalId, commentId, visible) =>
        (await workStructure()).goalDetails.setGoalCommentVisibility(
          org,
          goalId,
          commentId,
          visible
        ),
    },
    comments: {
      listVisibleComments: async (org, issue) =>
        (await comments()).listVisibleComments(org, issue),
      create: async (org, issue, body) =>
        (await comments()).create(org, issue, body),
      setCommentVisibility: async (org, issue, commentId, visible) =>
        (await comments()).setCommentVisibility(org, issue, commentId, visible),
    },
    discussions: {
      listDiscussions: async (org, project, query, clientVisibleOnly) =>
        (await discussions()).listDiscussions(
          org,
          project,
          query,
          clientVisibleOnly
        ),
      retrieveDiscussion: async (org, project, id) =>
        (await discussions()).retrieveDiscussion(org, project, id),
      listPosts: async (org, project, id, query) =>
        (await discussions()).listPosts(org, project, id, query),
      createPost: async (org, project, id, body) =>
        (await discussions()).createPost(org, project, id, body),
    },
    attachments: {
      listAttachmentLinks: async (org, project, query) =>
        (
          await import('../modules/portal/attachment-links.service.js')
        ).listAttachmentLinks(org, project, query),
    },
    collaboration: {
      listActivityForScope: async (tenantId, project, query) =>
        (
          await import('../modules/collaboration/index.js')
        ).listActivityForScope(tenantId, project, query),
    },
    automation: {
      createNotificationRecord: async (tenantId, input) =>
        (
          await import('../modules/automation/index.js')
        ).createNotificationRecord(tenantId, input),
    },
  }
}

const issues = () => import('../modules/issues/index.js')
const workStructure = () => import('../modules/work-structure/index.js')
const comments = () => import('../modules/comments/index.js')
const discussions = () => import('../modules/discussions/index.js')
