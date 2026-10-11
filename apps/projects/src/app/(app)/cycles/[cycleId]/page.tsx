import type { Metadata } from 'next'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { CycleDetailData } from './_components/cycle-detail-data'

type Props = { params: Promise<{ cycleId: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { cycleId } = await params
  return { title: cycleId }
}

export default async function CycleDetailPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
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
