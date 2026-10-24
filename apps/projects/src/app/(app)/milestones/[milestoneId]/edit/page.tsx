import type { Metadata } from 'next'
import { milestoneMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { EditMilestoneData } from '@/features/projects/components/edit-milestone-data'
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
  return milestoneMetadata(params, 'Edit')
}

export default async function EditMilestonePage({ params }: Props) {
  await requireAppAccess({ module: 'milestones', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { milestoneId } = await params

  return (
    <div className="projects-page">
      <ProjectsPageHeader eyebrow="Milestones" title="Edit milestone" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <EditMilestoneData orgId={orgId} milestoneId={milestoneId} />
      </Suspense>
    </div>
  )
}
