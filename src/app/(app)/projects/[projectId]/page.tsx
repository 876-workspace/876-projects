import { MilestoneProvenance } from '@/features/projects/components/milestone-provenance'
import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { Page, PageBack } from '@/design-system/layout/page'
import { ProjectDetailData } from './_components/project-detail-data.js'
import { ProjectDetailSkeleton } from './_components/project-detail-skeleton.js'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

type Props = { params: Promise<{ projectId: string }> }

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params)
}

export default async function ProjectDetailPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <Page>
      <PageBack href="/projects" label="Projects" />
      <Suspense fallback={null}>
        <MilestoneProvenance orgId={orgId} projectId={projectId} />
      </Suspense>
      <Suspense fallback={<ProjectDetailSkeleton />}>
        <ProjectDetailData
          orgId={orgId}
          userId={userId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
          roleKeys={access.permissions}
        />
      </Suspense>
    </Page>
  )
}
