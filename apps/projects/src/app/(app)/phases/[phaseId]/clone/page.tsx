import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ClonePhaseData } from '@/features/projects/components/clone-phase-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

type Props = { params: Promise<{ phaseId: string }> }

export const metadata: Metadata = { title: 'Clone phase' }

export default async function ClonePhasePage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.create' })
  const { orgId } = await requireProjectsContext()
  const { phaseId } = await params

  return (
    <div className="projects-page">
      <ProjectsPageHeader eyebrow="Phases" title="Clone phase" />
      <Suspense fallback={<ProjectsSkeleton className="h-72 max-w-2xl" />}>
        <ClonePhaseData orgId={orgId} phaseId={phaseId} />
      </Suspense>
    </div>
  )
}
