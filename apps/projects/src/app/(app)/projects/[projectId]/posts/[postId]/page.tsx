import { projects } from '@/lib/clients/projects'
import { getPostDisplayTitle } from '@876/projects/post-display-title'
import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { PostThreadData } from '@/features/collaboration/components/discussion-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { PostFeedSkeleton } from '@/features/collaboration/components/post-skeleton'
import { ProjectTabs } from '../../_components/project-tabs'

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { projectId, postId } = await params
  const result = await projects.discussions.retrieve(orgId, projectId, postId)
  return { title: result.data ? getPostDisplayTitle(result.data) : 'Post' }
}

type Props = { params: Promise<{ projectId: string; postId: string }> }

export default async function PostThreadPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId, postId } = await params

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link
          href={`/projects/${encodeURIComponent(projectId)}/posts`}
          className="hover:text-fg"
        >
          ‹ Posts
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <Suspense fallback={<PostFeedSkeleton />}>
        <PostThreadData
          orgId={orgId}
          projectId={projectId}
          postId={postId}
          userId={userId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
