import Link from 'next/link'
import { Suspense } from 'react'
import { PlanData } from '@/features/collaboration/components/plans-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata = { title: 'Edit plan' }
export default async function EditPlanPage({
  params,
}: {
  params: Promise<{ projectId: string; planId: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'projects.edit' })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId, planId } = await params
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`}
            className="hover:text-fg"
          >
            Plan
          </Link>
        }
        title="Edit plan"
      />
      <Suspense
        fallback={
          <div role="status" aria-label="Loading editor">
            <ProjectsSkeleton className="h-64" />
          </div>
        }
      >
        <PlanData
          orgId={orgId}
          userId={userId}
          projectId={projectId}
          planId={planId}
          canEdit
          editing
        />
      </Suspense>
    </div>
  )
}
