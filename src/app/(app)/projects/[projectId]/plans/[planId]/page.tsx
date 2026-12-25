import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import Link from 'next/link'
import { Suspense } from 'react'
import { parseActivityParams } from '@/features/activity/activity-params'
import { PlanHistory } from '@/features/activity/plan-history'
import { PlanData } from '@/features/collaboration/components/plans-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'
import { Page, PageBack } from '@/design-system/layout/page'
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
      <PageBack
        href={`/projects/${encodeURIComponent(projectId)}/plans`}
        label="Plans"
      />
      <ProjectBreadcrumb
        projectId={projectId}
        section={{
          label: 'Plans',
          href: `/projects/${encodeURIComponent(projectId)}/plans`,
        }}
      />
      <ProjectTabs projectId={projectId} />
      <nav aria-label="Plan views">
        <Link
          href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}/phases`}
          className="text-fg inline-flex min-h-11 items-center underline-offset-2 hover:underline"
        >
          Phases
        </Link>
      </nav>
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
