import { canAccess } from '@/lib/auth/access-context'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import {
  ISSUE_PRIORITIES,
  type IssuePriority,
  type ListIssuesQuery,
} from '@876/projects/contracts'

import { IssuesData } from '@/features/projects/components/issues-data'
import {
  IssuesGridControlsProvider,
  IssuesViewLayout,
} from '@/features/projects/components/issues-grid-controls'
import {
  ISSUE_STATUS_VIEWS,
  resolveIssueStatusIds,
} from '@/features/projects/issue-status-views'
import { loadWorkflowStateOptions } from '@/features/projects/workflow-state-options'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveListView } from '@/lib/personalization/list-view'
import { Callout } from '@/design-system/data/callout'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { ListViewPreferenceProvider } from '@/design-system/data/list-view-switcher'
import { Page } from '@/design-system/layout/page'
import { ProjectTabs } from '../_components/project-tabs.js'
import {
  buildProjectIssueViewSections,
  buildSaveableIssueFilter,
} from '@/features/projects/saved-views/work-filter'
import { ProjectWorkTabs } from '@/features/projects/saved-views/project-work-tabs'
import { SavedViewsRail } from '@/features/projects/saved-views/saved-views-rail'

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
  const explicitStatus = search.status || undefined

  const [projectResult, teamsResult, viewsResult, stateOptions, statusView] =
    await Promise.all([
      projects.projects.retrieve(orgId, projectId),
      projects.projectTeams.list(orgId, projectId),
      projects.savedViews.list(orgId, {
        subjectType: 'issue',
        scopeType: 'project',
        scopeId: projectId,
      }),
      loadWorkflowStateOptions(orgId),
      resolveListView(
        'project-issues.status',
        explicitStatus,
        ISSUE_STATUS_VIEWS,
        'active'
      ),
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
  const currentView = search.view || 'all'
  const hasView = currentView !== 'all'
  const selectedTeamId = search.team || undefined
  const selectedPriority: IssuePriority | undefined =
    search.priority &&
    ISSUE_PRIORITIES.includes(
      search.priority as (typeof ISSUE_PRIORITIES)[number]
    )
      ? (search.priority as IssuePriority)
      : undefined

  const statusIds =
    hasView && !explicitStatus
      ? undefined
      : resolveIssueStatusIds(statusView.value, stateOptions.scopedStates)

  const baseQuery: ListIssuesQuery = {
    project: projectResult.data.id,
    limit: 25,
    startingAfter: search.cursor,
    statusIds,
    ...(selectedTeamId ? { teamId: selectedTeamId } : {}),
    ...(selectedPriority ? { priority: selectedPriority } : {}),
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
  if (hasView) pagingParams.set('view', currentView)
  if (explicitStatus) pagingParams.set('status', explicitStatus)
  if (selectedTeamId) pagingParams.set('team', selectedTeamId)
  if (selectedPriority) pagingParams.set('priority', selectedPriority)
  const paginationHref = `/projects/${encodeURIComponent(
    projectResult.data.id
  )}/issues${pagingParams.size ? `?${pagingParams}` : ''}`
  const canCreate = canAccess(access, 'issues.create')
  const viewSections = buildProjectIssueViewSections(
    projectResult.data.id,
    savedViews,
    {
      teamId: selectedTeamId,
      priority: selectedPriority,
    }
  )

  return (
    <Page>
      <ProjectTabs projectId={projectResult.data.id} />

      <div className="mt-4">
        <ListViewPreferenceProvider
          resource="project-issues.layout"
          options={['list', 'grid']}
          defaultView="list"
        >
          <IssuesGridControlsProvider>
            <ProjectWorkTabs
              title={projectResult.data.name}
              projectId={projectResult.data.id}
              currentView={currentView}
              statusValue={statusView.value}
              explicitStatus={explicitStatus}
              statusPreference={statusView.preference}
              savedViews={savedViews}
              participatingTeams={participatingTeams}
              selectedTeamId={selectedTeamId}
              selectedPriority={selectedPriority}
              currentFilters={buildSaveableIssueFilter({
                filter: query.filter,
                assignee: query.assignee,
                team: query.teamId,
                priority: selectedPriority,
              })}
              canEdit={canCreate}
              newIssueHref={
                canCreate
                  ? `/issues/new?project=${encodeURIComponent(projectResult.data.id)}`
                  : undefined
              }
            />

            {stateOptions.error ? (
              <div className="mb-4">
                <Callout
                  tone="negative"
                  role="alert"
                  label="Some issue data could not be loaded"
                >
                  {stateOptions.error.message}
                </Callout>
              </div>
            ) : null}

            <IssuesViewLayout
              savedViewsRail={
                <SavedViewsRail
                  sections={viewSections}
                  activeValue={currentView}
                  label="Project issue views"
                />
              }
            >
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
            </IssuesViewLayout>
          </IssuesGridControlsProvider>
        </ListViewPreferenceProvider>
      </div>
    </Page>
  )
}
