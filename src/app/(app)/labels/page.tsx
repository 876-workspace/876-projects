import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LabelsData } from '@/features/projects/components/labels-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'Labels' }

export default async function LabelsPage() {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'labels.view',
  })
  const canEdit = canAccess(access, 'labels.create')

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Labels"
        actions={
          canEdit ? (
            <div className="flex gap-2">
              <ProjectsButton href="/labels/new?group=1" variant="secondary">
                Add group
              </ProjectsButton>
              <ProjectsButton href="/labels/new">Add</ProjectsButton>
            </div>
          ) : undefined
        }
      />
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <LabelsData canEdit={canEdit} />
      </Suspense>
    </div>
  )
}
