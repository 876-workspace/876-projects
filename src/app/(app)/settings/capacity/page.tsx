import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CapacityListData } from '@/features/reports/components/capacity-list-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'Capacity' }

export default async function CapacitySettingsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Capacity"
        description="Weekly availability per member."
        actions={
          <ProjectsButton href="/settings/capacity/new">Add</ProjectsButton>
        }
      />
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <CapacityListData orgId={orgId} />
      </Suspense>
    </div>
  )
}
