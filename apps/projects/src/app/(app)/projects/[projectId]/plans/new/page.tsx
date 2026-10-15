import Link from 'next/link'

import { PlanForm } from '@/features/collaboration/components/plan-form'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

export const metadata = { title: 'New plan' }
export default async function NewPlanPage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'projects.edit' })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/plans`}
            className="hover:text-fg"
          >
            Plans
          </Link>
        }
        title="New plan"
      />
      <PlanForm
        projectId={projectId}
        draftScope={{
          tenantId: orgId,
          userId,
          projectId,
          pageId: null,
          kind: 'plan',
        }}
      />
    </div>
  )
}
