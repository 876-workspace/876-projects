import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { ProjectVerificationView } from '@/features/projects/verification/project-verification-view'
import { getProjectVerificationRollup } from '@/server/modules/projects/project-verification.service'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Verification')
}

export default async function ProjectVerificationPage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  const projectResult = await projects.projects.retrieve(orgId, projectId)

  if (projectResult.error?.code === 'projects/project-not-found') notFound()
  if (projectResult.error || !projectResult.data) {
    return (
      <ProjectsNotice
        title="Project could not be loaded"
        description={projectResult.error?.message ?? 'Please try again.'}
      />
    )
  }

  const tenantId = (projectResult.data as any).tenantId ?? orgId
  const rollup = await getProjectVerificationRollup(tenantId, projectResult.data.id)

  if (rollup.error || !rollup.data) {
    return (
      <ProjectsNotice
        title="Verification could not be loaded"
        description={rollup.error?.message ?? 'Please try again.'}
      />
    )
  }

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader
        title={`${projectResult.data.name} Verification`}
        description="Every acceptance criterion and verification check traced through Issues and Runs."
      />

      <div className="mt-4">
        <ProjectVerificationView
          projectId={projectId}
          data={rollup.data}
        />
      </div>
    </div>
  )
}
