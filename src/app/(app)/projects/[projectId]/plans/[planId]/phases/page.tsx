import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { loadPlanPhases } from '@/features/projects/plans/phases/load-phases'
import { PlanPhasesView } from '@/features/projects/plans/phases/plan-phases-view'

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
      <ProjectsNotice
        title="The phases could not be loaded"
        description={result.message}
      />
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
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`}
            className="hover:text-fg inline-flex min-h-11 items-center"
          >
            Plan
          </Link>
        }
        title="Phases"
      />
      <Suspense
        fallback={
          <div role="status" aria-label="Loading phases">
            <ProjectsSkeleton className="h-64" />
          </div>
        }
      >
        <PhasesData orgId={orgId} projectId={projectId} planId={planId} />
      </Suspense>
    </div>
  )
}
