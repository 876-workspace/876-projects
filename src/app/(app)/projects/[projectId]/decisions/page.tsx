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
import { DecisionInboxView } from '@/features/projects/decisions/decision-inbox-view'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Decisions')
}

export default async function ProjectDecisionsPage({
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

  const id = projectResult.data.id
  const [proposed, accepted, replaced] = await Promise.all([
    projects.delivery.decisions.listForProject(orgId, id, {
      status: ['proposed'],
    }),
    projects.delivery.decisions.listForProject(orgId, id, {
      status: ['accepted'],
    }),
    projects.delivery.decisions.listForProject(orgId, id, {
      status: ['superseded'],
    }),
  ])
  const failed = proposed.error ?? accepted.error ?? replaced.error
  if (failed || !proposed.data || !accepted.data || !replaced.data) {
    return (
      <ProjectsNotice
        title="Decisions could not be loaded"
        description={failed?.message ?? 'Please try again.'}
      />
    )
  }

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader
        title={`${projectResult.data.name} Decisions`}
        description="Review architecture and design choices proposed by agents."
      />
      <div className="mt-4">
        <DecisionInboxView
          projectId={projectId}
          proposed={proposed.data.data}
          accepted={accepted.data.data}
          replaced={replaced.data.data}
        />
      </div>
    </div>
  )
}
