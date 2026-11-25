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
import { GlossaryView } from '@/features/glossary/glossary-view'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Glossary')
}

export default async function ProjectGlossaryPage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  await requireAppAccess({
    module: 'documentation',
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
  const termsResult = await projects.knowledge.glossaryTerms.list(orgId, {
    project: id,
    limit: 50,
  })

  if (termsResult.error || !termsResult.data) {
    return (
      <div className="projects-page">
        <ProjectBreadcrumb projectId={projectId} />
        <ProjectTabs projectId={projectId} />
        <ProjectsPageHeader title={`${projectResult.data.name} Glossary`} />
        <div className="mt-4">
          <ProjectsNotice
            title="Glossary could not be loaded"
            description={termsResult.error?.message ?? 'Please try again.'}
          />
        </div>
      </div>
    )
  }

  const base = `/projects/${encodeURIComponent(projectId)}`

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader title={`${projectResult.data.name} Glossary`} />
      <div className="mt-4">
        <GlossaryView
          terms={termsResult.data.data}
          initialHasMore={termsResult.data.has_more}
          fetchParams={{ project: id }}
          projectId={id}
          projectName={projectResult.data.name}
          docsHref={`${base}/docs`}
          decisionsHref={`${base}/decisions`}
          sharedGlossaryHref="/glossary"
        />
      </div>
    </div>
  )
}
