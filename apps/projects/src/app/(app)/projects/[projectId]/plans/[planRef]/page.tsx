import Link from 'next/link'
import { Suspense } from 'react'
import { PlanData } from '@/features/collaboration/components/plans-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectTabs } from '../../_components/project-tabs'

export const metadata = { title: 'Plan' }
export default async function PlanPage({
  params,
}: {
  params: Promise<{ projectId: string; planRef: string }>
}) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, planRef } = await params
  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link
          href={`/projects/${encodeURIComponent(projectId)}/plans`}
          className="hover:text-fg"
        >
          Plans
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <Suspense
        fallback={
          <div role="status" aria-label="Loading plan">
            <ProjectsSkeleton className="h-64" />
          </div>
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
