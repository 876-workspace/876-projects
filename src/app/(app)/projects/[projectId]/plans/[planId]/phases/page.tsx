import type { Metadata } from 'next'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { loadWorkUsage } from '@/features/usage/load-work-usage'
import { WorkUsageData } from '@/features/usage/work-usage-data'
import { phaseLines } from '@/features/usage/work-usage-model'
import { Page } from '@/design-system/layout/page'
import { loadPlanPhases } from '@/features/projects/plans/phases/load-phases'
import { PlanPhasesView } from '@/features/projects/plans/phases/plan-phases-view'
import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Plan phases' }

async function PhasesData({
  orgId,
  projectId,
  planId,
  canViewUsage,
}: {
  orgId: string
  projectId: string
  planId: string
  canViewUsage: boolean
}) {
  const result = await loadPlanPhases(projects, orgId, planId)
  if (!result.ok)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The phases could not be loaded"
      >
        {result.message}
      </Callout>
    )
  return (
    <>
      <PlanPhasesView context={result.context} projectId={projectId} />
      {canViewUsage ? (
        <Suspense fallback={<Skeleton className="h-40" />}>
          <WorkUsageData
            orgId={orgId}
            projectId={projectId}
            usage={loadWorkUsage(
              orgId,
              { planId, projectId, groupBy: 'phase' },
              (summary) => phaseLines(summary, result.context.phases)
            )}
          />
        </Suspense>
      ) : null}
    </>
  )
}

export default async function PlanPhasesPage({
  params,
}: {
  params: Promise<{ projectId: string; planId: string }>
}) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, planId } = await params
  return (
    <Page>
      <Suspense
        fallback={
          <div role="status" aria-label="Loading phases">
            <Skeleton className="h-64" />
          </div>
        }
      >
        <PhasesData
          orgId={orgId}
          projectId={projectId}
          planId={planId}
          canViewUsage={canAccess(access, 'delivery.view')}
        />
      </Suspense>
    </Page>
  )
}
