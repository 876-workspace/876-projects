import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewCycleData } from '@/features/projects/components/new-cycle-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'New cycle' }

export default async function NewCyclePage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow="Cycles"
        title="New cycle"
        description="Define a new planning cycle."
      />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <NewCycleData />
      </Suspense>
    </div>
  )
}
