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
import { ProjectRunsView } from '@/features/projects/runs/project-runs-view'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Runs')
}

export default async function ProjectRunsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{
    team?: string
    issue?: string
    agent?: string
  }>
}) {
  await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const search = await searchParams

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

  const rollup = await projects.projects.runs(orgId, projectResult.data.id, {
    team: search.team,
    issue: search.issue,
    agent: search.agent,
  })

  if (rollup.error || !rollup.data) {
    return (
      <Page>
        <Callout tone="negative" role="alert" label="Runs could not be loaded">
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
        <ProjectRunsView
          title={`${projectResult.data.name} Runs`}
          description="Delivery runs, agent execution sessions, checks and pull requests."
          projectId={projectId}
          data={rollup.data}
          currentFilters={{
            team: search.team,
            issue: search.issue,
            agent: search.agent,
          }}
        />
      </div>
    </Page>
  )
}
