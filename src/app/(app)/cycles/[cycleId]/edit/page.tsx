import type { Metadata } from 'next'
import { cycleMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { EditCycleData } from '@/features/projects/components/edit-cycle-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

type Props = { params: Promise<{ cycleId: string }> }

export async function generateMetadata({
  params,
}: {
  params: Promise<{ cycleId: string }>
}): Promise<Metadata> {
  return cycleMetadata(params, 'Edit')
}

export default async function EditCyclePage({ params }: Props) {
  await requireAppAccess({ module: 'cycles', permission: 'projects.edit' })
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
