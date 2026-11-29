import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import Link from 'next/link'

import { PlanForm } from '@/features/collaboration/components/plan-form'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'New plan')
}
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
          planId: null,
          kind: 'plan',
        }}
      />
    </div>
  )
}
