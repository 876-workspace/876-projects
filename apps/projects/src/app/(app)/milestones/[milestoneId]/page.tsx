import type { Metadata } from 'next'
import { milestoneMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { MilestoneDetailData } from './_components/milestone-detail-data'

type Props = {
  params: Promise<{ milestoneId: string }>
  searchParams: Promise<{ issue?: string }>
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ milestoneId: string }>
}): Promise<Metadata> {
  return milestoneMetadata(params)
}

export default async function MilestoneDetailPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'milestones',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const [{ milestoneId }, { issue }] = await Promise.all([params, searchParams])

  return (
    <div className="projects-page">
      <Suspense fallback={<ProjectsSkeleton className="h-[32rem]" />}>
        <MilestoneDetailData
          orgId={orgId}
          milestoneId={milestoneId}
          issueRef={issue}
          currentUserId={access.subject.userId}
          canEdit={canAccess(access, 'projects.edit')}
          canCreate={canAccess(access, 'projects.create')}
        />
      </Suspense>
    </div>
  )
}
