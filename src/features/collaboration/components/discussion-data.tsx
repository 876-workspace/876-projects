import { notFound } from 'next/navigation'
import { projects } from '@/lib/clients/projects'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { PostFeed, PostThread } from './post-feed.js'

type Props = {
  orgId: string
  userId: string
  projectId: string
  canEdit: boolean
}
export async function ProjectPostsData({ orgId, ...props }: Props) {
  const [result, members] = await Promise.all([
    projects.discussions.list(orgId, props.projectId, { limit: 25 }),
    loadMemberLabels(orgId),
  ])
  if (result.error || !result.data)
    return <ProjectsNotice title="Posts could not be loaded." />
  return (
    <PostFeed
      {...props}
      orgId={orgId}
      initial={result.data}
      labels={members.labels}
      avatars={members.avatars}
    />
  )
}

export async function PostThreadData({
  orgId,
  postId,
  ...props
}: Props & { postId: string }) {
  const [root, replies, members] = await Promise.all([
    projects.discussions.retrieve(orgId, props.projectId, postId),
    projects.discussions.listPosts(orgId, props.projectId, postId, {
      limit: 25,
    }),
    loadMemberLabels(orgId),
  ])
  if (root.error?.code === 'projects/discussion-not-found') notFound()
  if (root.error || !root.data || replies.error || !replies.data)
    return <ProjectsNotice title="The post could not be loaded." />
  return (
    <PostThread
      {...props}
      orgId={orgId}
      root={root.data}
      initialReplies={replies.data}
      labels={members.labels}
      avatars={members.avatars}
    />
  )
}
