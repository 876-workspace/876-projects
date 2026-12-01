import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { loadPlanPhases } from '@/features/projects/plans/phases/load-phases'
import { PlanPhasesView } from '@/features/projects/plans/phases/plan-phases-view'
import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Plan phases' }

async function PhasesData({
  orgId,
  projectId,
  planId,
}: {
  orgId: string
  projectId: string
  planId: string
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
  return <PlanPhasesView context={result.context} projectId={projectId} />
}

export default async function PlanPhasesPage({
  params,
}: {
  params: Promise<{ projectId: string; planId: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { projectId, planId } = await params
  const planHref = `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`
  return (
    <Page>
      <PageBack href={planHref} label="Plan" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link
            href={planHref}
            className="hover:text-fg inline-flex min-h-11 items-center"
          >
            Plan
          </Link>
        </p>
        <PageTitle>Phases</PageTitle>
      </PageHeader>
      <Suspense
        fallback={
          <div role="status" aria-label="Loading phases">
            <Skeleton className="h-64" />
          </div>
        }
      >
        <PhasesData orgId={orgId} projectId={projectId} planId={planId} />
      </Suspense>
    </Page>
  )
}
