import type { Metadata } from 'next'
import { Suspense } from 'react'

import { EditPhaseData } from '@/features/projects/components/edit-phase-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

type Props = { params: Promise<{ phaseId: string }> }

export const metadata: Metadata = { title: 'Edit phase' }

export default async function EditPhasePage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { phaseId } = await params

  return (
    <div className="projects-page">
      <ProjectsPageHeader eyebrow="Phases" title="Edit phase" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <EditPhaseData orgId={orgId} phaseId={phaseId} />
      </Suspense>
    </div>
  )
}
