import { RecoverableSection } from '@/design-system/layout/recoverable-section'
import { MilestoneProvenance } from '@/features/projects/components/milestone-provenance'
import type { Metadata } from 'next'
import { goalMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { GoalDetailData } from './_components/goal-detail-data.js'
import { Page } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

type Props = {
  params: Promise<{ goalId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ goalId: string }>
}): Promise<Metadata> {
  return goalMetadata(params)
}

export default async function GoalDetailPage({ params, searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'goals',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const [{ goalId }, search] = await Promise.all([params, searchParams])

  return (
    <Page>
      <RecoverableSection title="Milestone history could not be loaded">
        <Suspense fallback={<Skeleton className="h-4 w-40" />}>
          <MilestoneProvenance
            orgId={orgId}
            goalId={goalId}
            canPromote={
              canAccess(access, 'projects.edit') &&
              canAccess(access, 'projects.create')
            }
          />
        </Suspense>
      </RecoverableSection>
      <RecoverableSection title="Goal overview could not be loaded">
        <Suspense fallback={<Skeleton className="h-[32rem]" />}>
          <GoalDetailData
            orgId={orgId}
            goalId={goalId}
            searchParams={search}
            currentUserId={access.subject.userId}
            canEdit={canAccess(access, 'projects.edit')}
            canViewUsage={canAccess(access, 'delivery.view')}
          />
        </Suspense>
      </RecoverableSection>
    </Page>
  )
}
