import { Suspense } from 'react'
import { PageBreadcrumb } from '@/components/page-breadcrumb'
import { PlanData } from '@/features/collaboration/components/plans-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { ProjectTabs } from '../../_components/project-tabs'

export const metadata = { title: 'Plan' }
export default async function PlanPage({
  params,
}: {
  params: Promise<{ projectId: string; planRef: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, planRef } = await params
  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <PageBreadcrumb
        href={`/projects/${encodeURIComponent(projectId)}/plans`}
        label="Plans"
        className="mb-4"
      />
      <ProjectTabs projectId={projectId} />
      <Suspense
        fallback={
          <div
            className="bg-muted h-64 animate-pulse"
            aria-label="Loading plan"
          />
        }
      >
        <PlanData
          orgId={orgId}
          projectId={projectId}
          planRef={planRef}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
