import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import Link from 'next/link'
import { Suspense } from 'react'
import { PlanData } from '@/features/collaboration/components/plans-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string; planId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Plan')
}
export default async function PlanPage({
  params,
}: {
  params: Promise<{ projectId: string; planId: string }>
}) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId, planId } = await params
  return (
    <div className="projects-page">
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
            <ProjectsSkeleton className="h-64" />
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
    </div>
  )
}
