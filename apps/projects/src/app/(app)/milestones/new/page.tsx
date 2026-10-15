import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewMilestoneData } from '@/features/projects/components/new-milestone-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'New milestone' }

export default async function NewMilestonePage() {
  await requireAppAccess({ module: 'milestones', permission: 'projects.create' })

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow="Milestones"
        title="New milestone"
        description="Define a new delivery milestone."
      />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <NewMilestoneData />
      </Suspense>
    </div>
  )
}
