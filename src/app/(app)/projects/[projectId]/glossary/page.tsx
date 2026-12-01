import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Page, PageHeader, PageTitle } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { GlossaryView } from '@/features/glossary/glossary-view'
import { Callout } from '@/design-system/data/callout'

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
      <Callout tone="negative" role="alert" label="Project could not be loaded">
        {projectResult.error?.message ?? 'Please try again.'}
      </Callout>
    )
  }

  const id = projectResult.data.id
  const termsResult = await projects.knowledge.glossaryTerms.list(orgId, {
    project: id,
    limit: 50,
  })

  if (termsResult.error || !termsResult.data) {
    return (
      <Page>
        <ProjectBreadcrumb projectId={projectId} />
        <ProjectTabs projectId={projectId} />
        <PageHeader>
          <PageTitle>{`${projectResult.data.name} Glossary`}</PageTitle>
        </PageHeader>
        <Callout
          tone="negative"
          role="alert"
          label="Glossary could not be loaded"
        >
          {termsResult.error?.message ?? 'Please try again.'}
        </Callout>
      </Page>
    )
  }

  const base = `/projects/${encodeURIComponent(projectId)}`

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageHeader>
        <PageTitle>{`${projectResult.data.name} Glossary`}</PageTitle>
      </PageHeader>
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
    </Page>
  )
}
