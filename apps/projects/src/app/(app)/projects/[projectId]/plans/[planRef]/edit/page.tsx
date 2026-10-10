import { Suspense } from 'react'
import { PageBreadcrumb } from '@/components/page-breadcrumb'
import { PlanData } from '@/features/collaboration/components/plans-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata = { title: 'Edit plan' }
export default async function EditPlanPage({
  params,
}: {
  params: Promise<{ projectId: string; planRef: string }>
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId, planRef } = await params
  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <PageBreadcrumb
        href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planRef)}`}
        label="Plan"
        className="mb-6"
      />
      <Suspense
        fallback={
          <div
            className="bg-muted h-64 animate-pulse"
            aria-label="Loading editor"
          />
        }
      >
        <PlanData
          orgId={orgId}
          userId={userId}
          projectId={projectId}
          planRef={planRef}
          canEdit
          editing
        />
      </Suspense>
    </div>
  )
}
