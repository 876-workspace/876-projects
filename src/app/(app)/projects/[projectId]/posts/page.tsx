import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import { ProjectPostsData } from '@/features/collaboration/components/discussion-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { PostFeedSkeleton } from '@/features/collaboration/components/post-skeleton'
import { Page } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Posts')
}

type Props = { params: Promise<{ projectId: string }> }

export default async function ProjectPostsPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />

      <Suspense fallback={<PostFeedSkeleton />}>
        <ProjectPostsData
          orgId={orgId}
          userId={userId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </Page>
  )
}
