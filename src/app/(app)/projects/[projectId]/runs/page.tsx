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
import { ProjectRunsView } from '@/features/projects/runs/project-runs-view'
import { getProjectRunsRollup } from '@/server/modules/projects/project-runs.service'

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
      <ProjectsNotice
        title="Project could not be loaded"
        description={projectResult.error?.message ?? 'Please try again.'}
      />
    )
  }

  // Tenant ID from retrieved project
  const tenantId = (projectResult.data as any).tenantId ?? orgId

  const rollup = await getProjectRunsRollup(tenantId, projectResult.data.id, {
    teamId: search.team,
    issueId: search.issue,
    agent: search.agent,
  })

  if (rollup.error || !rollup.data) {
    return (
      <ProjectsNotice
        title="Runs could not be loaded"
        description={rollup.error?.message ?? 'Please try again.'}
      />
    )
  }

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader
        title={`${projectResult.data.name} Runs`}
        description="Delivery runs, agent execution sessions, checks and pull requests."
      />

      <div className="mt-4">
        <ProjectRunsView
          projectId={projectId}
          data={rollup.data}
          currentFilters={{
            team: search.team,
            issue: search.issue,
            agent: search.agent,
          }}
        />
      </div>
    </div>
  )
}
