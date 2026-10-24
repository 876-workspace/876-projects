import type { Metadata } from 'next'
import { milestoneMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { CloneMilestoneData } from '@/features/projects/components/clone-milestone-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

type Props = { params: Promise<{ milestoneId: string }> }

export async function generateMetadata({
  params,
}: {
  params: Promise<{ milestoneId: string }>
}): Promise<Metadata> {
  return milestoneMetadata(params, 'Clone')
}

export default async function CloneMilestonePage({ params }: Props) {
  await requireAppAccess({
    module: 'milestones',
    permission: 'projects.create',
  })
  const { orgId } = await requireProjectsContext()
  const { milestoneId } = await params

  return (
    <div className="projects-page">
      <ProjectsPageHeader eyebrow="Milestones" title="Clone milestone" />
      <Suspense fallback={<ProjectsSkeleton className="h-72 max-w-2xl" />}>
        <CloneMilestoneData orgId={orgId} milestoneId={milestoneId} />
      </Suspense>
    </div>
  )
}
