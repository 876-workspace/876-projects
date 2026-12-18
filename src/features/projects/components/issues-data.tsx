import { buildIssueCollection } from './issue-collection-context'
import type {
  IssueDisplayProperty,
  IssueDisplayState,
  ListIssuesQuery,
} from '@876/projects/contracts'
import { DEFAULT_ISSUE_DISPLAY } from '@876/projects/contracts'
import { createIssueGroups } from '@/features/projects/issue-grouping'
import { IssueSelectionBar } from '@/features/projects/components/issue-selection-bar'
import { IssueBulkActions } from '@/features/projects/components/issue-bulk-actions'
import { IssueSelectionCommands } from '@/features/projects/components/issue-selection-commands'
import { IssueSelectionProvider } from '@/features/projects/issue-selection'
import { loadWorkflowStateOptions } from '@/features/projects/workflow-state-options'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { issueNextPageHref } from './issue-page-cursor'
import { IssuesCollectionView } from './issues-grid-controls'
import { DataTablePagination } from '@/design-system/data/data-table-pagination'
import type { IssueGroupBy } from '@/types/issues'
import { Callout } from '@/design-system/data/callout'
import { FailureNotice } from '@/design-system/data/failure-notice'
import { UnavailableRegion } from '@/design-system/data/unavailable-region'
import { webErrorMessage } from '@/lib/service-outage'

export async function IssuesData({
  query,
  groupBy,
  display = DEFAULT_ISSUE_DISPLAY,
  paginationHref = '/issues',
  supportingNotice = true,
}: {
  query: ListIssuesQuery
  groupBy: IssueGroupBy
  display?: IssueDisplayState
  paginationHref?: string
  /** False when the page already shows the notice for its supporting data. */
  supportingNotice?: boolean
}) {
  const { orgId, userId } = await requireProjectsContext()
  const [result, members, stateOptions, labels, projectList] =
    await Promise.all([
      query.statusIds?.length === 0
        ? { data: null, error: null }
        : projects.issues.list(orgId, query),
      loadMemberLabels(orgId),
      loadWorkflowStateOptions(orgId),
      projects.labels.list(orgId),
      projects.projects.list(orgId, { limit: 100 }),
    ])
  const pageRows = result.data?.data ?? []
  const rows = pageRows.filter(
    (issue) => display.showSubIssues || !issue.parentIssueId
  )
  const loadError =
    result.error ?? members.error ?? stateOptions.error ?? labels.error
  if (result.error?.code === 'projects/forbidden')
    return (
      <Callout
        tone="negative"
        role="alert"
        label="You do not have access to these issues"
      >
        {webErrorMessage(result.error)}
      </Callout>
    )
  // The page owns the one notice; the list region stays compact.
  if (result.error)
    return <UnavailableRegion message="Issues could not be loaded." />
  const filtered = Boolean(
    query.q ||
    query.status ||
    query.statusIds ||
    query.priority ||
    query.assignee ||
    query.creator
  )
  const groups =
    groupBy === 'none'
      ? []
      : createIssueGroups(rows, groupBy, members.labels).filter(
          (group) => display.showEmptyGroups || group.issues.length > 0
        )
  const actions = {
    statuses: stateOptions.states.map((state) => ({
      key: state.key,
      label: state.name,
    })),
    projects: (projectList.data?.data ?? []).map((project) => ({
      id: project.id,
      name: project.name,
    })),
    currentUserId: userId,
  }

  const foldedGroupProperty: Partial<
    Record<IssueGroupBy, IssueDisplayProperty>
  > = {
    status: 'status',
    priority: 'priority',
    project: 'project',
    assignee: 'assignee',
  }
  const hiddenByGroup = foldedGroupProperty[groupBy]
  const groupedProperties = hiddenByGroup
    ? display.properties.filter((prop) => prop !== hiddenByGroup)
    : display.properties
  const singleFilteredStatus =
    typeof query.status === 'string' &&
    query.status !== 'all' &&
    query.status !== 'active' &&
    !query.status.includes(',')
      ? (stateOptions.states.find((state) => state.key === query.status)
          ?.name ?? query.status)
      : null
  const ungroupedProperties =
    singleFilteredStatus && rows.length >= 2
      ? display.properties.filter((prop) => prop !== 'status')
      : display.properties

  const previousHref = query.startingAfter ? paginationHref : null
  const nextHref = issueNextPageHref(
    paginationHref,
    result.data?.has_more ?? false,
    pageRows
  )
  const countLabel =
    groupBy === 'none'
      ? `${rows.length} ${rows.length === 1 ? 'issue' : 'issues'} in this view`
      : `${rows.length} ${rows.length === 1 ? 'issue' : 'issues'} across ${groups.length} ${groups.length === 1 ? 'group' : 'groups'}`

  return (
    <IssueSelectionProvider visibleIds={rows.map((issue) => issue.id)}>
      <div className="flex flex-col gap-3">
        {loadError && supportingNotice ? (
          <FailureNotice
            label="Some issue data could not be loaded"
            error={loadError}
          />
        ) : null}
        <IssuesCollectionView
          collection={groupBy === 'none' ? buildIssueCollection(
            paginationHref,
            query.startingAfter,
            projects.issues.collectionQuery(query),
            !display.showSubIssues
          ) : undefined}
          rows={rows}
          groups={groups}
          groupBy={groupBy}
          display={display}
          ungroupedProperties={ungroupedProperties}
          groupedProperties={groupedProperties}
          userLabels={members.labels}
          projectLabels={Object.fromEntries(
            (projectList.data?.data ?? []).map((project) => [
              project.id,
              project.name,
            ])
          )}
          actions={actions}
          constantNote={
            singleFilteredStatus && rows.length >= 2
              ? `Every issue is ${singleFilteredStatus}.`
              : undefined
          }
          emptyTitle={filtered ? 'No matching issues' : 'No issues yet'}
          emptyDescription={
            filtered
              ? 'Try adjusting the filters.'
              : 'Create an issue to track a problem, request, or investigation.'
          }
          pagination={
            <DataTablePagination
              countLabel={
                groupBy === 'none' || groups.length > 0
                  ? countLabel
                  : '0 issues in this view'
              }
              previousHref={previousHref}
              nextHref={nextHref}
              previousLabel="First page"
              nextLabel="Next page"
            />
          }
        />
        <IssueSelectionBar>
          <IssueBulkActions
            issues={rows}
            statuses={actions.statuses}
            members={members.memberOptions ?? []}
            labels={labels.data?.data ?? []}
            projects={actions.projects}
            currentUserId={userId}
          />
        </IssueSelectionBar>
        <IssueSelectionCommands
          issues={rows}
          projects={actions.projects}
          statuses={actions.statuses}
          members={members.memberOptions ?? []}
          labels={labels.data?.data ?? []}
          currentUserId={userId}
        />
      </div>
    </IssueSelectionProvider>
  )
}
