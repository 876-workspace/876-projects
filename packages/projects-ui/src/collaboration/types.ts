export type ActivityItem = {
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

export type Discussion = {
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

export type DiscussionPost = {
  object: 'projects.discussion-post'
  id: string
  authorLabel: string
  bodyMarkdown: string
  editedAt: number | null
  createdAt: number
}

export type ClientGrant = {
  object: 'projects.client-grant'
  id: string
  projectId: string
  userLabel: string
  invitedAt: number
  revokedAt: number | null
}
