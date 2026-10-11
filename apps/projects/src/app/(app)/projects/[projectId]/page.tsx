import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectDetailData } from './_components/project-detail-data'
import { ProjectDetailSkeleton } from './_components/project-detail-skeleton'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

type Props = { params: Promise<{ projectId: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { projectId } = await params
  return { title: projectId }
}

export default async function ProjectDetailPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <div className="projects-page">
      <Suspense fallback={<ProjectDetailSkeleton />}>
        <ProjectDetailData
          orgId={orgId}
          userId={userId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
          roleKeys={access.permissions}
        />
      </Suspense>
    </div>
  )
}
