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
import { IssuesTable } from '@/design-system/data/issues-table'
import { ProjectsPagination } from '@/design-system/data/projects-pagination'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import type { IssueGroupBy } from '@/types/issues'

export async function IssuesData({
  query,
  groupBy,
  display = DEFAULT_ISSUE_DISPLAY,
  paginationHref = '/issues',
}: {
  query: ListIssuesQuery
  groupBy: IssueGroupBy
  display?: IssueDisplayState
  paginationHref?: string
}) {
  const { orgId, userId } = await requireProjectsContext()
  const [result, members, stateOptions, labels, projectList] =
    await Promise.all([
      projects.issues.list(orgId, query),
      loadMemberLabels(orgId),
      loadWorkflowStateOptions(orgId),
      projects.labels.list(orgId),
      projects.projects.list(orgId, { limit: 100 }),
    ])
  const rows = (result.data?.data ?? []).filter(
    (issue) => display.showSubIssues || !issue.parentIssueId
  )
  const loadError =
    result.error ?? members.error ?? stateOptions.error ?? labels.error
  if (result.error)
    return (
      <ProjectsNotice
        title={
          result.error.code === 'projects/forbidden'
            ? 'You do not have access to these issues'
            : 'Issues could not be loaded'
        }
        description={result.error.message}
      />
    )
  const filtered = Boolean(
    query.q || query.status || query.priority || query.assignee || query.creator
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
  const nextHref =
    result.data?.has_more && rows.length
      ? `${paginationHref}${paginationHref.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(rows.at(-1)!.id)}`
      : null
  const countLabel =
    groupBy === 'none'
      ? `${rows.length} ${rows.length === 1 ? 'issue' : 'issues'} in this view`
      : `${rows.length} ${rows.length === 1 ? 'issue' : 'issues'} across ${groups.length} ${groups.length === 1 ? 'group' : 'groups'}`

  return (
    <IssueSelectionProvider visibleIds={rows.map((issue) => issue.id)}>
      <div className="flex flex-col gap-3">
        {loadError ? (
          <ProjectsNotice
            title="Some issue data could not be loaded"
            description={loadError.message}
          />
        ) : null}
        {groupBy === 'none' || groups.length === 0 ? (
          <>
            <IssuesTable
              issues={groupBy === 'none' ? rows : []}
              issuesHref="/issues"
              properties={ungroupedProperties}
              userLabels={members.labels}
              projectLabels={Object.fromEntries(
                (projectList.data?.data ?? []).map((project) => [
                  project.id,
                  project.name,
                ])
              )}
              simplifiedColumns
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
            />
          </>
        ) : (
          <div className="flex flex-col gap-5">
            {groups.map((group) => (
              <section key={group.key} aria-label={group.label}>
                <ProjectsSectionHeading
                  title={group.label}
                  detail={`${group.issues.length} ${group.issues.length === 1 ? 'issue' : 'issues'}`}
                />
                <IssuesTable
                  issues={group.issues}
                  issuesHref="/issues"
                  properties={groupedProperties}
                  userLabels={members.labels}
                  projectLabels={Object.fromEntries(
                    (projectList.data?.data ?? []).map((project) => [
                      project.id,
                      project.name,
                    ])
                  )}
                  simplifiedColumns
                  actions={actions}
                />
              </section>
            ))}
          </div>
        )}
        <div className="border-divider border-t px-4 pt-3 pb-1">
          <ProjectsPagination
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
        </div>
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
