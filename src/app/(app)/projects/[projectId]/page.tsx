import { RecoverableSection } from '@/design-system/layout/recoverable-section'
import { Skeleton } from '@/design-system/data/skeleton'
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

type Props = {
  params: Promise<{ projectId: string }>
  searchParams?: Promise<{ customize?: string | string[] }>
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params)
}

export default async function ProjectDetailPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params
  const customizing = (await searchParams)?.customize === '1'

  return (
    <Page>
      <PageBack href="/projects" label="Projects" />
      <RecoverableSection title="Project history could not be loaded">
        <Suspense fallback={<Skeleton className="h-4 w-40" />}>
          <MilestoneProvenance orgId={orgId} projectId={projectId} />
        </Suspense>
      </RecoverableSection>
      <RecoverableSection title="Project overview could not be loaded">
        <Suspense fallback={<ProjectDetailSkeleton />}>
          <ProjectDetailData
            orgId={orgId}
            userId={userId}
            projectId={projectId}
            canEdit={canAccess(access, 'projects.edit')}
            roleKeys={access.permissions}
            customizing={customizing}
          />
        </Suspense>
      </RecoverableSection>
    </Page>
  )
}
