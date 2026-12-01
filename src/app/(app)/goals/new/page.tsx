import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewGoalData } from '@/features/projects/components/new-goal-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'New goal' }

export default async function NewGoalPage() {
  await requireAppAccess({ module: 'goals', permission: 'projects.create' })

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow="Goals"
        title="New goal"
        description="Define a new goal."
      />
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <NewGoalData />
      </Suspense>
    </div>
  )
}
