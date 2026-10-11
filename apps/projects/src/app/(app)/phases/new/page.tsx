import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewPhaseData } from '@/features/projects/components/new-phase-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'New phase' }

export default async function NewPhasePage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.create' })

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow="Phases"
        title="New phase"
        description="Define a new delivery phase."
      />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <NewPhaseData />
      </Suspense>
    </div>
  )
}
