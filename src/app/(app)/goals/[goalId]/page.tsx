import type { Metadata } from 'next'
import { goalMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { GoalDetailData } from './_components/goal-detail-data.js'

type Props = {
  params: Promise<{ goalId: string }>
  searchParams: Promise<{ issue?: string }>
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ goalId: string }>
}): Promise<Metadata> {
  return goalMetadata(params)
}

export default async function GoalDetailPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'goals',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const [{ goalId }, { issue }] = await Promise.all([params, searchParams])

  return (
    <div className="projects-page">
      <Suspense fallback={<ProjectsSkeleton className="h-[32rem]" />}>
        <GoalDetailData
          orgId={orgId}
          goalId={goalId}
          issueRef={issue}
          currentUserId={access.subject.userId}
          canEdit={canAccess(access, 'projects.edit')}
          canCreate={canAccess(access, 'projects.create')}
        />
      </Suspense>
    </div>
  )
}
