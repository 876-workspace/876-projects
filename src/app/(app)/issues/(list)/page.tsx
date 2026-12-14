import type { Metadata } from 'next'
import { Suspense } from 'react'
import { resolveWorkspaceSavedFilter, savedWorkspaceDisplay, workspaceIssueViewSnapshot } from '@/features/projects/saved-views/workspace-saved-view'

import { WorkspaceIssueFilterBar } from '@/features/projects/saved-views/workspace-issue-filter-bar'
import { IssuesData } from '@/features/projects/components/issues-data'
import { IssuesViewLayout } from '@/features/projects/components/issues-grid-controls'
import { SavedViewsRail } from '@/features/projects/saved-views/saved-views-rail'
import { parseIssueFilters } from '@/features/projects/issue-filters'
import {
  ISSUE_STATUS_VIEWS,
  resolveIssueStatusIds,
} from '@/features/projects/issue-status-views'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { loadWorkflowStateOptions } from '@/features/projects/workflow-state-options'
import { canAccess } from '@/lib/auth/access-context'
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
import type { ViewHeadingSection } from '@/design-system/data/view-heading'
import { Page } from '@/design-system/layout/page'
import type { IssueSearchParams } from '@/types/issues'

export const metadata: Metadata = { title: 'Issues' }

const ISSUE_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Identifier' },
  { label: 'Title' },
  { label: 'Status', cell: 'badge' },
  { label: 'Priority' },
  { label: 'Assignee' },
  { label: 'Updated' },
]

type Props = { searchParams: Promise<IssueSearchParams> }

export default async function IssuesPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const params = await searchParams
  const [
    stateOptions,
    projectList,
    labelList,
    memberResult,
    savedViewsResult,
    statusView,
  ] = await Promise.all([
    loadWorkflowStateOptions(orgId),
    projects.projects.list(orgId, { limit: 100 }),
    projects.labels.list(orgId),
    loadMemberLabels(orgId),
    projects.savedViews.list(orgId, {
      subjectType: 'issue',
      scopeType: 'tenant',
    }),
    resolveListView(
      'issues.status',
      params.status,
      ISSUE_STATUS_VIEWS,
      'active'
    ),
  ])
  const savedViews = savedViewsResult.data?.data ?? []
  const activeSavedView =
    params.view &&
    params.view !== 'all' &&
    params.view !== 'mine' &&
    params.view !== 'created'
      ? savedViews.find((view) => view.id === params.view)
      : undefined
  const filters = parseIssueFilters(
    params,
    'none',
    activeSavedView ? savedWorkspaceDisplay(activeSavedView.display) : undefined
  )
  const savedFilter = activeSavedView
    ? resolveWorkspaceSavedFilter(
        activeSavedView.filters,
        filters.filter,
        Boolean(params.f)
      )
    : null
  const hasExplicitStatus = ISSUE_STATUS_VIEWS.some(
    ({ value }) => value === params.status
  )
  const statusIds =
    activeSavedView && !hasExplicitStatus
      ? undefined
      : resolveIssueStatusIds(statusView.value, stateOptions.scopedStates)
  const noCompletedStates = statusView.value === 'completed' && statusIds?.length === 0
  const query = {
    ...filters.query,
    status: undefined,
    statusIds,
    ...(params.view === 'mine' ? { assignee: userId } : {}),
    ...(params.view === 'created' ? { creator: userId } : {}),
    ...(savedFilter?.ok ? { filter: savedFilter.filter } : {}),
  }
  const viewSections: ViewHeadingSection[] = [
    {
      label: 'DEFAULT VIEWS',
      views: [
        { value: 'all', label: 'Workspace', href: '/issues' },
        { value: 'mine', label: 'My Issues', href: '/issues?view=mine' },
        {
          value: 'created',
          label: 'Created by me',
          href: '/issues?view=created',
        },
      ],
    },
    ...(savedViews.length > 0
      ? [
          {
            label: 'SAVED VIEWS',
            views: savedViews.map((view) => ({
              value: view.id,
              label: view.name,
              href: `/issues?view=${encodeURIComponent(view.id)}`,
            })),
          },
        ]
      : []),
  ]
  const pagingParams = new URLSearchParams()
  for (const [key, value] of Object.entries(params))
    if (value && key !== 'cursor') pagingParams.set(key, value)
  const paginationHref = `/issues${pagingParams.size ? `?${pagingParams}` : ''}`
  const values = {
    ...filters.values,
    status: undefined,
    ...(params.view === 'mine' ? { assignee: userId } : {}),
  }
  const chromeError =
    stateOptions.error ??
    projectList.error ??
    labelList.error ??
    memberResult.error
  const memberOptions = Object.entries(memberResult.labels).map(
    ([memberId, label]) => ({
      userId: memberId,
      label,
    })
  )
  const selectedView =
    activeSavedView?.id ??
    (params.view === 'mine' || params.view === 'created'
      ? params.view
      : undefined)
  const canCreate = canAccess(access, 'issues.create')

  return (
    <Page>
      <ListViewPreferenceProvider
        resource="issues.layout"
        options={['list', 'grid']}
        defaultView="list"
      >
        <WorkspaceIssueFilterBar
          heading={{
            titleDropdown: true,
            label: 'Issues',
            basePath: '/issues',
            resource: 'issues.status',
            initialPreference: statusView.preference,
            value: params.status === undefined ? (selectedView ?? statusView.value) : statusView.value,
            sections: [
              { label: 'Status', views: ISSUE_STATUS_VIEWS },
              ...viewSections.map((section) => ({
                ...section,
                views: section.views.filter((view) => view.value !== 'all'),
              })),
            ],
          }}
          toolbar={{
            primaryLabel: canCreate ? 'New issue' : undefined,
            primaryHref: canCreate ? '/issues/new' : undefined,
            action: '/issues',
            values,
            groupBy: filters.groupBy,
            projects: projectList.data?.data ?? [],
            labels: labelList.data?.data ?? [],
            members: memberOptions,
            states: stateOptions.states.map((state) => ({ key: state.key, label: state.name })),
            statusInHeading: true,
            defaultStatus: 'active',
            filter: filters.filter,
            display: filters.display,
            hasSavedView: Boolean(activeSavedView),
            orgId,
            userId,
            canCreate,
          }}
          snapshot={workspaceIssueViewSnapshot({
            ...query,
            filter: query.filter,
            malformed: Boolean((params.f && !filters.filter) || (savedFilter && !savedFilter.ok) || (stateOptions.error && statusIds !== undefined)),
            display: filters.display,
          })}
          canEdit={canAccess(access, 'projects.edit')}
          userId={userId}
          view={activeSavedView ? {
            id: activeSavedView.id, name: activeSavedView.name,
            visibility: activeSavedView.visibility, ownerUserId: activeSavedView.ownerUserId,
          } : undefined}
        />

        {chromeError ? (
          <div className="mb-4">
            <Callout
              tone="negative"
              role="alert"
              label="Some issue data could not be loaded"
            >
              {chromeError.message}
            </Callout>
          </div>
        ) : null}

        <IssuesViewLayout
          savedViewsRail={
            <SavedViewsRail
              sections={viewSections}
              activeValue={params.view ?? 'all'}
              label="Issue views"
            />
          }
        >
          {savedFilter && !savedFilter.ok ? (
            <Callout tone="negative" role="alert" label="This saved view could not be applied">
              Review the saved conditions or clear the temporary filter.
            </Callout>
          ) : noCompletedStates ? (
            <p className="text-fg-muted px-3 py-4 text-sm">{stateOptions.error ? 'Completed issues could not be loaded.' : 'No completed issues.'}</p>
          ) : (
          <Suspense
            fallback={
              <DataTableSkeleton
                columns={ISSUE_SKELETON_COLUMNS}
                card={false}
              />
            }
          >
            <IssuesData
              query={query}
              groupBy={filters.groupBy}
              display={filters.display}
              paginationHref={paginationHref}
            />
          </Suspense>
          )}
        </IssuesViewLayout>
      </ListViewPreferenceProvider>
    </Page>
  )
}
