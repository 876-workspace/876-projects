export type UiActivityItem = {
  href?: string
  object: 'projects.activity'
  id: string
  kind: string
  subjectType:
    | 'project'
    | 'milestone'
    | 'work-item'
    | 'timesheet'
    | 'automation-run'
    | 'discussion'
  subjectId: string
  subjectLabel: string
  actorLabel: string | null
  summary: string
  createdAt: number
}

export type UiDiscussion = {
  object: 'projects.discussion'
  id: string
  projectId: string
  title: string
  pinned: boolean
  locked: boolean
  clientVisible: boolean
  postCount: number
  lastPostAt: number | null
  createdAt: number
}

export type UiDiscussionPost = {
  object: 'projects.discussion-post'
  id: string
  authorLabel: string
  bodyMarkdown: string
  contentFormat: 'markdown' | 'richdoc'
  /** Canonical rich payload; present only when contentFormat is richdoc. */
  content?: unknown
  editedAt: number | null
  createdAt: number
}

export type UiClientGrant = {
  object: 'projects.client-grant'
  id: string
  projectId: string
  userLabel: string
  invitedAt: number
  revokedAt: number | null
}

export type FollowSubjectType = 'project' | 'milestone' | 'work-item'

export type { ActivityFeed, DiscussionPost } from '@876/projects'

export type MentionMember = {
  userId: string
  label: string
}
