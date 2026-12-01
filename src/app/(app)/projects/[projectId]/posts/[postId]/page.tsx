import { projects } from '@/lib/clients/projects'
import { getPostDisplayTitle } from '@876/projects/post-display-title'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { PostThreadData } from '@/features/collaboration/components/discussion-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { PostFeedSkeleton } from '@/features/collaboration/components/post-skeleton'
import { Page, PageBack } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'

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
    <Page>
      <PageBack
        href={`/projects/${encodeURIComponent(projectId)}/posts`}
        label="Posts"
      />
      <ProjectBreadcrumb
        projectId={projectId}
        section={{
          label: 'Posts',
          href: `/projects/${encodeURIComponent(projectId)}/posts`,
        }}
      />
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
    </Page>
  )
}
