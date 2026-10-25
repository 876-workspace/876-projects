import { canAccess } from '@/lib/auth/access-context'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { IssuesData } from '@/features/projects/components/issues-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectTabs } from '../_components/project-tabs.js'

export default async function ProjectIssuesPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ cursor?: string }>
}) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const { cursor } = await searchParams
  const result = await projects.projects.retrieve(orgId, projectId)
  if (result.error?.code === 'projects/project-not-found') notFound()
  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="Project could not be loaded"
        description={result.error?.message ?? 'Please try again.'}
      />
    )
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title={`${result.data.name} issues`}
        actions={
          canAccess(access, 'issues.create') ? (
            <ProjectsButton
              href={`/issues/new?project=${encodeURIComponent(result.data.id)}`}
            >
              New issue
            </ProjectsButton>
          ) : null
        }
      />
      <ProjectTabs projectId={result.data.id} />
      <Suspense fallback={<ProjectsTableSkeleton rows={8} columns={7} />}>
        <IssuesData
          query={{ project: result.data.id, limit: 25, startingAfter: cursor }}
          groupBy="none"
          paginationHref={`/projects/${encodeURIComponent(result.data.id)}/issues`}
        />
      </Suspense>
    </div>
  )
}
