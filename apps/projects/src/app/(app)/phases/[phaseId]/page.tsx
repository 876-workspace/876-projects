import type { Metadata } from 'next'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { PhaseDetailData } from './_components/phase-detail-data'

type Props = {
  params: Promise<{ phaseId: string }>
  searchParams: Promise<{ issue?: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { phaseId } = await params
  return { title: phaseId }
}

export default async function PhaseDetailPage({ params, searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const [{ phaseId }, { issue }] = await Promise.all([params, searchParams])

  return (
    <div className="projects-page">
      <Suspense fallback={<ProjectsSkeleton className="h-[32rem]" />}>
        <PhaseDetailData
          orgId={orgId}
          phaseId={phaseId}
          issueRef={issue}
          currentUserId={access.subject.userId}
          canEdit={canAccess(access, 'projects.edit')}
          canCreate={canAccess(access, 'projects.create')}
        />
      </Suspense>
    </div>
  )
}
