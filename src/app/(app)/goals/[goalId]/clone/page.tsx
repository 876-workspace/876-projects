import type { Metadata } from 'next'
import { goalMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { CloneGoalData } from '@/features/projects/components/clone-goal-data'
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
  return goalMetadata(params, 'Clone')
}

export default async function CloneGoalPage({ params }: Props) {
  await requireAppAccess({
    module: 'goals',
    permission: 'projects.create',
  })
  const { orgId } = await requireProjectsContext()
  const { goalId } = await params

  return (
    <div className="projects-page">
      <ProjectsPageHeader eyebrow="Goals" title="Clone goal" />
      <Suspense fallback={<ProjectsSkeleton className="h-72 max-w-2xl" />}>
        <CloneGoalData orgId={orgId} goalId={goalId} />
      </Suspense>
    </div>
  )
}
