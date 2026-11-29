import type { Metadata } from 'next'
import { cycleMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { CycleDetailData } from './_components/cycle-detail-data.js'

type Props = { params: Promise<{ cycleId: string }> }

export async function generateMetadata({
  params,
}: {
  params: Promise<{ cycleId: string }>
}): Promise<Metadata> {
  return cycleMetadata(params)
}

export default async function CycleDetailPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'cycles',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { cycleId } = await params

  return (
    <div className="projects-page">
      <Suspense fallback={<ProjectsSkeleton className="h-[32rem]" />}>
        <CycleDetailData
          orgId={orgId}
          cycleId={cycleId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
