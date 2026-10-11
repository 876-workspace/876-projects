import type { Metadata } from 'next'
import { Suspense } from 'react'

import { EditCycleData } from '@/features/projects/components/edit-cycle-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

type Props = { params: Promise<{ cycleId: string }> }

export const metadata: Metadata = { title: 'Edit cycle' }

export default async function EditCyclePage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { cycleId } = await params

  return (
    <div className="projects-page">
      <ProjectsPageHeader eyebrow="Cycles" title="Edit cycle" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <EditCycleData orgId={orgId} cycleId={cycleId} />
      </Suspense>
    </div>
  )
}
