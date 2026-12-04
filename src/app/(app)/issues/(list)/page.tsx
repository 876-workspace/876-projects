import type { Metadata } from 'next'
import { Suspense } from 'react'
import { issueFilterSchema } from '@876/projects/contracts'

import { IssueFilterBar } from '@/features/projects/components/issue-filter-bar'
import { IssuesData } from '@/features/projects/components/issues-data'
import { IssuesViewLayout } from '@/features/projects/components/issues-grid-controls'
import { SavedViewsRail } from '@/features/projects/saved-views/saved-views-rail'
import { parseIssueFilters } from '@/features/projects/issue-filters'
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
import {
  ViewHeading,
  type ViewHeadingSection,
} from '@/design-system/data/view-heading'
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

const ISSUE_STATUS_VIEWS = [
  { value: 'active', label: 'Active issues' },
  { value: 'started', label: 'In progress issues' },
  { value: 'completed', label: 'Completed issues' },
  { value: 'canceled', label: 'Canceled issues' },
  { value: 'all', label: 'All issues' },
]

type Props = { searchParams: Promise<IssueSearchParams> }

export default async function IssuesPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const params = await searchParams
  const filters = parseIssueFilters(params)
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
  const parsedSavedFilter = activeSavedView?.filters
    ? issueFilterSchema.safeParse(activeSavedView.filters)
    : null
  const statusIds =
    statusView.value === 'all'
      ? undefined
      : stateOptions.scopedStates
          .filter((state) =>
            statusView.value === 'active'
              ? ['backlog', 'unstarted', 'started'].includes(state.category)
              : state.category === statusView.value
          )
          .map((state) => state.id)
  const query = {
    ...filters.query,
    status: undefined,
    statusIds,
    ...(params.view === 'mine' ? { assignee: userId } : {}),
    ...(params.view === 'created' ? { creator: userId } : {}),
    ...(!filters.filter && parsedSavedFilter?.success
      ? { filter: parsedSavedFilter.data }
      : {}),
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
        <IssueFilterBar
          titleView={
            <ViewHeading
              titleDropdown
              label="Issues"
              basePath="/issues"
              resource="issues.status"
              initialPreference={statusView.preference}
              value={
                params.status === undefined
                  ? (selectedView ?? statusView.value)
                  : statusView.value
              }
              sections={[
                { label: 'Status', views: ISSUE_STATUS_VIEWS },
                ...viewSections.map((section) => ({
                  ...section,
                  views: section.views.filter((view) => view.value !== 'all'),
                })),
              ]}
            />
          }
          primaryLabel={canCreate ? 'New issue' : undefined}
          primaryHref={canCreate ? '/issues/new' : undefined}
          action="/issues"
          values={values}
          groupBy={filters.groupBy}
          projects={projectList.data?.data ?? []}
          labels={labelList.data?.data ?? []}
          members={memberOptions}
          states={stateOptions.states.map((state) => ({
            key: state.key,
            label: state.name,
          }))}
          statusInHeading
          defaultStatus="active"
          filter={filters.filter}
          display={filters.display}
          orgId={orgId}
          userId={userId}
          canCreate={canCreate}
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
        </IssuesViewLayout>
      </ListViewPreferenceProvider>
    </Page>
  )
}
