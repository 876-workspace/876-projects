import { canAccess } from '@/lib/auth/access-context'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { IssuesData } from '@/features/projects/components/issues-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { Page } from '@/design-system/layout/page'
import { ProjectTabs } from '../_components/project-tabs.js'
import { buildSaveableIssueFilter } from '@/features/projects/saved-views/work-filter'
import { ProjectWorkTabs } from '@/features/projects/saved-views/project-work-tabs'
import type { ListIssuesQuery } from '@876/projects/contracts'

const PROJECT_ISSUE_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Identifier' },
  { label: 'Title' },
  { label: 'Status', cell: 'badge' },
  { label: 'Priority' },
  { label: 'Assignee' },
  { label: 'Updated' },
]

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
    ...(selectedTeamId ? { teamId: selectedTeamId } : {}),
  }

  const query: ListIssuesQuery = { ...baseQuery }

  if (currentView === 'mine') {
    query.assignee = userId
  } else if (currentView === 'blocked') {
    query.filter = {
      v: 1,
      root: {
        kind: 'group',
        op: 'and',
        children: [
          { kind: 'condition', field: 'blocked', operator: 'is', value: true },
        ],
      },
    }
  } else if (currentView === 'agent-active') {
    query.filter = {
      v: 1,
      root: {
        kind: 'group',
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
    }
  } else if (currentView === 'needs-verification') {
    query.filter = {
      v: 1,
      root: {
        kind: 'group',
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
    }
  } else if (currentView !== 'all') {
    const saved = savedViews.find((v) => v.id === currentView)
    if (saved && saved.filters) {
      query.filter = saved.filters as ListIssuesQuery['filter']
    }
  }

  const pagingParams = new URLSearchParams()
  if (currentView && currentView !== 'all')
    pagingParams.set('view', currentView)
  if (selectedTeamId) pagingParams.set('team', selectedTeamId)
  const paginationHref = `/projects/${encodeURIComponent(
    projectResult.data.id
  )}/issues${pagingParams.size ? `?${pagingParams}` : ''}`
  const canCreate = canAccess(access, 'issues.create')

  return (
    <Page>
      <ProjectTabs projectId={projectResult.data.id} />

      <div className="mt-4">
        <ProjectWorkTabs
          title={`${projectResult.data.name} issues`}
          projectId={projectResult.data.id}
          currentView={currentView}
          savedViews={savedViews}
          participatingTeams={participatingTeams}
          selectedTeamId={selectedTeamId}
          currentFilters={buildSaveableIssueFilter({
            filter: query.filter,
            assignee: query.assignee,
            team: query.teamId,
          })}
          canEdit={canCreate}
          newIssueHref={
            canCreate
              ? `/issues/new?project=${encodeURIComponent(projectResult.data.id)}`
              : undefined
          }
        />

        <Card className="py-2">
          <CardContent className="px-0">
            <Suspense
              fallback={
                <DataTableSkeleton
                  columns={PROJECT_ISSUE_SKELETON_COLUMNS}
                  card={false}
                />
              }
            >
              <IssuesData
                query={query}
                groupBy="none"
                paginationHref={paginationHref}
              />
            </Suspense>
          </CardContent>
        </Card>
      </div>
    </Page>
  )
}
