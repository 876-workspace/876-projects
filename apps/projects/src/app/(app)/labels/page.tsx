import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LabelsData } from '@/features/projects/components/labels-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'Labels' }

export default async function LabelsPage() {
  await requireAppAccess({ module: 'issues', permission: 'labels.view' })

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Labels"
        actions={<ProjectsButton href="/labels/new">Add</ProjectsButton>}
      />
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <LabelsData />
      </Suspense>
    </div>
  )
}
