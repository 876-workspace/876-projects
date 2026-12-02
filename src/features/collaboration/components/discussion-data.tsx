import { notFound } from 'next/navigation'
import { projects } from '@/lib/clients/projects'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { PostFeed, PostThread } from './post-feed.js'
import { Callout } from '@/design-system/data/callout'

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
    return (
      <Callout tone="negative" role="alert">
        Posts could not be loaded.
      </Callout>
    )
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
    return (
      <Callout tone="negative" role="alert">
        The post could not be loaded.
      </Callout>
    )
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
