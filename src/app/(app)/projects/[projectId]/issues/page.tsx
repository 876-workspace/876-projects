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
import { ProjectWorkTabs } from '@/features/projects/saved-views/project-work-tabs'
import type { ListIssuesQuery } from '@876/projects/contracts'

export default async function ProjectIssuesPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{
    cursor?: string
    view?: string
    team?: string
    q?: string
    status?: string
    priority?: string
  }>
}) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params
  const search = await searchParams

  const [projectResult, teamsResult, viewsResult] = await Promise.all([
    projects.projects.retrieve(orgId, projectId),
    projects.projectTeams.list(orgId, projectId),
    projects.savedViews.list(orgId, {
      subjectType: 'issue',
      scopeType: 'project',
      scopeId: projectId,
    }),
  ])

  if (projectResult.error?.code === 'projects/project-not-found') notFound()
  if (projectResult.error || !projectResult.data) {
    return (
      <ProjectsNotice
        title="Project could not be loaded"
        description={projectResult.error?.message ?? 'Please try again.'}
      />
    )
  }

  const participatingTeams = (teamsResult.data?.data ?? []).map((pt) => ({
    teamId: pt.teamId,
    key: pt.team.key,
    name: pt.team.name,
  }))

  const savedViews = viewsResult.data?.data ?? []
  const currentView = search.view ?? 'all'
  const selectedTeamId = search.team || undefined

  const baseQuery: ListIssuesQuery = {
    project: projectResult.data.id,
    limit: 25,
    startingAfter: search.cursor,
    ...(selectedTeamId ? { team: selectedTeamId } : {}),
  }

  let query: ListIssuesQuery = { ...baseQuery }

  if (currentView === 'mine') {
    query.assignee = userId
  } else if (currentView === 'blocked') {
    query.filter = JSON.stringify({
      version: 1,
      root: {
        op: 'and',
        children: [
          { kind: 'condition', field: 'blocked', operator: 'is', value: true },
        ],
      },
    })
  } else if (currentView === 'agent-active') {
    query.filter = JSON.stringify({
      version: 1,
      root: {
        op: 'and',
        children: [
          {
            kind: 'condition',
            field: 'agentActive',
            operator: 'is',
            value: true,
          },
        ],
      },
    })
  } else if (currentView === 'needs-verification') {
    query.filter = JSON.stringify({
      version: 1,
      root: {
        op: 'and',
        children: [
          {
            kind: 'condition',
            field: 'needsVerification',
            operator: 'is',
            value: true,
          },
        ],
      },
    })
  } else if (currentView !== 'all') {
    const saved = savedViews.find((v) => v.id === currentView)
    if (saved && saved.filters) {
      query.filter = JSON.stringify(saved.filters)
    }
  }

  const pagingParams = new URLSearchParams()
  if (currentView && currentView !== 'all') pagingParams.set('view', currentView)
  if (selectedTeamId) pagingParams.set('team', selectedTeamId)
  const paginationHref = `/projects/${encodeURIComponent(
    projectResult.data.id
  )}/issues${pagingParams.size ? `?${pagingParams}` : ''}`

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title={`${projectResult.data.name} issues`}
        actions={
          canAccess(access, 'issues.create') ? (
            <ProjectsButton
              href={`/issues/new?project=${encodeURIComponent(
                projectResult.data.id
              )}`}
            >
              New issue
            </ProjectsButton>
          ) : null
        }
      />
      <ProjectTabs projectId={projectResult.data.id} />

      <div className="mt-4 flex flex-col gap-4">
        <ProjectWorkTabs
          projectId={projectResult.data.id}
          currentView={currentView}
          savedViews={savedViews}
          participatingTeams={participatingTeams}
          selectedTeamId={selectedTeamId}
          currentFilters={query.filter ? JSON.parse(query.filter) : undefined}
          canEdit={canAccess(access, 'issues.create')}
        />

        <Suspense fallback={<ProjectsTableSkeleton rows={8} columns={7} />}>
          <IssuesData
            query={query}
            groupBy="none"
            paginationHref={paginationHref}
          />
        </Suspense>
      </div>
    </div>
  )
}
