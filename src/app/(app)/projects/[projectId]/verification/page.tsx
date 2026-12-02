import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { Page } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { ProjectVerificationView } from '@/features/projects/verification/project-verification-view'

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
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="Project could not be loaded"
        >
          {projectResult.error?.message ?? 'Please try again.'}
        </Callout>
      </Page>
    )
  }

  const rollup = await projects.projects.verification(
    orgId,
    projectResult.data.id
  )

  if (rollup.error || !rollup.data) {
    return (
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="Verification could not be loaded"
        >
          {rollup.error?.message ?? 'Please try again.'}
        </Callout>
      </Page>
    )
  }

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <div className="mt-4">
        <ProjectVerificationView
          title={`${projectResult.data.name} Verification`}
          description="Every acceptance criterion and verification check traced through Issues and Runs."
          projectId={projectId}
          data={rollup.data}
        />
      </div>
    </Page>
  )
}
