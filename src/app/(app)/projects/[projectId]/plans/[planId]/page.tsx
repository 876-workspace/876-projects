import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'
import { parseActivityParams } from '@/features/activity/activity-params'
import { PlanHistory } from '@/features/activity/plan-history'
import { loadWorkUsage } from '@/features/usage/load-work-usage'
import { WorkUsageData } from '@/features/usage/work-usage-data'
import { stageLines } from '@/features/usage/work-usage-model'
import { PlanData } from '@/features/collaboration/components/plans-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { Page } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string; planId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Plan')
}
export default async function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; planId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId, planId } = await params
  const activity = parseActivityParams(await searchParams)
  return (
    <Page>
      <Suspense
        fallback={
          <div role="status" aria-label="Loading plan">
            <Skeleton className="h-64" />
          </div>
        }
      >
        <PlanData
          orgId={orgId}
          userId={userId}
          projectId={projectId}
          planId={planId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
      {canAccess(access, 'delivery.view') ? (
        <Suspense fallback={<Skeleton className="h-40" />}>
          <WorkUsageData
            orgId={orgId}
            projectId={projectId}
            usage={loadWorkUsage(
              orgId,
              { planId, projectId, groupBy: 'stage' },
              stageLines
            )}
          />
        </Suspense>
      ) : null}
      <Suspense
        key={JSON.stringify(activity)}
        fallback={<Skeleton className="h-40" />}
      >
        <PlanHistory
          orgId={orgId}
          projectId={projectId}
          planId={planId}
          params={activity}
        />
      </Suspense>
    </Page>
  )
}
