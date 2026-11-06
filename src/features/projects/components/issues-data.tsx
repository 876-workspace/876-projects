import Link from 'next/link'
import type {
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
              properties={display.properties}
              userLabels={members.labels}
              selectable={rows.length > 0}
              actions={actions}
              emptyTitle={filtered ? 'No matching issues' : 'No issues yet'}
              emptyDescription={
                filtered
                  ? 'Try adjusting the filters.'
                  : 'Create an issue to track a problem, request, or investigation.'
              }
            />
            <p className="text-fg-muted border-line text-caption mt-2 border-t pt-2.5">
              {groupBy === 'none'
                ? `${rows.length} issues in this view`
                : '0 issues in this view'}
            </p>
          </>
        ) : (
          <div className="flex flex-col gap-5">
            {groups.map((group) => (
              <section key={group.key} aria-label={group.label}>
                <ProjectsSectionHeading
                  title={group.label}
                  detail={`${group.issues.length} issues`}
                />
                <IssuesTable
                  issues={group.issues}
                  issuesHref="/issues"
                  properties={display.properties}
                  userLabels={members.labels}
                  selectable
                  actions={actions}
                />
              </section>
            ))}
          </div>
        )}
        {query.startingAfter ? (
          <Link
            className="text-info text-sm hover:underline"
            href={paginationHref}
          >
            First page
          </Link>
        ) : null}
        {result.data?.has_more && rows.length ? (
          <Link
            className="text-info text-sm hover:underline"
            href={`${paginationHref}${paginationHref.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(rows.at(-1)!.id)}`}
          >
            Next page
          </Link>
        ) : null}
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
