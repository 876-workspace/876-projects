import { notFound } from 'next/navigation'
import { Markdown } from '@876/ui/markdown'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { mapDiscussion, mapDiscussionPost } from '../mappers'
import { stripMentionTokens } from '../mentions'
import {
  DiscussionControls,
  DiscussionReplyForm,
  DiscussionThreadView,
  NewDiscussionForm,
} from './discussion-forms'
import { DiscussionList } from './discussion-list'
import type { MentionMember } from '@/types/collaboration'

async function loadMembers(orgId: string): Promise<readonly MentionMember[]> {
  const members = await loadMemberLabels(orgId)
  return Object.entries(members.labels).map(([userId, label]) => ({
    userId,
    label,
  }))
}

export async function ProjectDiscussionsData({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const [discussionsResult, members] = await Promise.all([
    projects.discussions.list(orgId, projectId, { limit: 100 }),
    loadMembers(orgId),
  ])
  if (discussionsResult.error || !discussionsResult.data)
    return (
      <ProjectsNotice
        title="Discussions could not be loaded"
        description={
          discussionsResult.error?.message ?? 'Discussions could not be loaded.'
        }
      />
    )

  const sorted = [...discussionsResult.data.data].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return b.createdAt - a.createdAt
  })

  return (
    <div className="flex min-w-0 flex-col gap-7">
      <NewDiscussionForm projectId={projectId} members={members} />
      <ProjectsSection
        aria-labelledby="recent-discussions-title"
        className="min-w-0"
      >
        <ProjectsSectionHeader
          id="recent-discussions-title"
          title="Recent discussions"
        />
        <ProjectsCard>
          <DiscussionList
            discussions={sorted.map(mapDiscussion)}
            hrefBase={`/projects/${encodeURIComponent(projectId)}/discussions`}
          />
        </ProjectsCard>
      </ProjectsSection>
    </div>
  )
}

export async function DiscussionThreadData({
  orgId,
  projectId,
  discussionId,
  canEdit,
}: {
  orgId: string
  projectId: string
  discussionId: string
  canEdit: boolean
}) {
  const [discussionResult, postsResult, membersResult] = await Promise.all([
    projects.discussions.retrieve(orgId, projectId, discussionId),
    projects.discussions.listPosts(orgId, projectId, discussionId, {
      limit: 100,
    }),
    loadMemberLabels(orgId),
  ])
  if (discussionResult.error?.code === 'projects/discussion-not-found')
    notFound()
  if (discussionResult.error || !discussionResult.data)
    return (
      <ProjectsNotice
        title="The discussion could not be loaded"
        description={
          discussionResult.error?.message ??
          'The discussion could not be loaded.'
        }
      />
    )

  const discussion = mapDiscussion(discussionResult.data)
  const members: MentionMember[] = Object.entries(membersResult.labels).map(
    ([userId, label]) => ({ userId, label })
  )
  const posts = (postsResult.data?.data ?? []).map((post) =>
    mapDiscussionPost(post, membersResult.labels)
  )

  return (
    <div className="flex min-w-0 flex-col gap-7">
      <div>
        <h1 className="projects-page-title">{discussion.title}</h1>
        {discussionResult.data.body ? (
          <Markdown
            content={stripMentionTokens(discussionResult.data.body)}
            className="text-fg-muted mt-2 text-[13px] leading-6 [&_p]:my-2"
          />
        ) : null}
      </div>
      {canEdit ? (
        <DiscussionControls projectId={projectId} discussion={discussion} />
      ) : null}
      <DiscussionThreadView discussion={discussion} posts={posts} />
      <DiscussionReplyForm
        projectId={projectId}
        discussionId={discussion.id}
        locked={discussion.locked}
        members={members}
      />
    </div>
  )
}
