import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'
import { DecisionRecordView } from '@/features/decisions/decision-record-view'
import { loadAllGlossaryTerms } from '@/features/glossary/load-glossary-terms'
import { Callout } from '@/design-system/data/callout'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string; decisionId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Decision')
}

export default async function ProjectDecisionPage({
  params,
}: {
  params: Promise<{ projectId: string; decisionId: string }>
}) {
  await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, decisionId } = await params

  const projectResult = await projects.projects.retrieve(orgId, projectId)
  if (projectResult.error?.code === 'projects/project-not-found') notFound()
  if (projectResult.error || !projectResult.data) {
    return (
      <Callout tone="negative" role="alert" label="Project could not be loaded">
        {projectResult.error?.message ?? 'Please try again.'}
      </Callout>
    )
  }
  const id = projectResult.data.id

  const decision = await projects.delivery.decisions.retrieve(orgId, decisionId)
  if (decision.error || !decision.data || decision.data.projectId !== id)
    notFound()

  const [references, history, impact, glossaryTerms] = await Promise.all([
    projects.delivery.decisions.references.list(orgId, decisionId),
    projects.delivery.decisions.history(orgId, decisionId),
    projects.delivery.decisions.impact(orgId, decisionId),
    loadAllGlossaryTerms(orgId, { project: id }),
  ])
  const failed = references.error ?? history.error ?? impact.error
  if (failed || !references.data || !history.data || !impact.data) {
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Decision could not be loaded"
      >
        {failed?.message ?? 'Please try again.'}
      </Callout>
    )
  }

  return (
    <div className="projects-page">
      <ProjectBreadcrumb
        projectId={projectId}
        section={{
          label: 'Decisions',
          href: `/projects/${encodeURIComponent(projectId)}/decisions`,
        }}
      />
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader
        title={`${decision.data.displayId ?? 'Decision'} ${decision.data.title}`}
        description={`${projectResult.data.name} decision record`}
      />
      <div className="mt-4">
        <DecisionRecordView
          projectId={projectId}
          decision={decision.data}
          references={references.data}
          history={history.data}
          impact={impact.data}
          glossaryTerms={glossaryTerms}
        />
      </div>
    </div>
  )
}
