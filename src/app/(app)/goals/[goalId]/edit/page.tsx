import type { Metadata } from 'next'
import { goalMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { EditGoalData } from '@/features/projects/components/edit-goal-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

type Props = { params: Promise<{ goalId: string }> }

export async function generateMetadata({
  params,
}: {
  params: Promise<{ goalId: string }>
}): Promise<Metadata> {
  return goalMetadata(params, 'Edit')
}

export default async function EditGoalPage({ params }: Props) {
  await requireAppAccess({ module: 'goals', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { goalId } = await params

  return (
    <div className="projects-page">
      <ProjectsPageHeader eyebrow="Goals" title="Edit goal" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <EditGoalData orgId={orgId} goalId={goalId} />
      </Suspense>
    </div>
  )
}
