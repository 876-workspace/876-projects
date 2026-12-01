import type {
  IssueClaim,
  IssueDisplayState,
  ListIssuesQuery,
} from '@876/projects/contracts'
import { DEFAULT_ISSUE_DISPLAY } from '@876/projects/contracts'
import { createIssueGroups } from '@/features/projects/issue-grouping'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  ProjectsBoard,
  ProjectsBoardCard,
} from '@/design-system/data/projects-board'
import type { IssueGroupBy } from '@/types/issues'

import { BoardDragBoard } from './board-drag-board.js'
import { IssueActionsMenu } from './issue-actions-menu.js'
import { IssueSelectionProvider } from '../issue-selection.js'
import { IssueSelectionBar } from './issue-selection-bar.js'
import { IssueSelectionCommands } from './issue-selection-commands.js'
import { IssueBulkActions } from './issue-bulk-actions.js'
import { IssueBoardSelectAll } from './issue-board-selection.js'
import { Callout } from '@/design-system/data/callout'

export async function BoardData({
  query,
  groupBy,
  display = DEFAULT_ISSUE_DISPLAY,
}: {
  query: ListIssuesQuery
  groupBy: IssueGroupBy
  display?: IssueDisplayState
}) {
  const { orgId, userId } = await requireProjectsContext()
  const [result, statesResult, members, projectList, labels, claimsResult] =
    await Promise.all([
      projects.issues.list(orgId, { ...query, limit: 100 }),
      projects.workflowStates.list(orgId),
      loadMemberLabels(orgId),
      projects.projects.list(orgId, { limit: 100 }),
      projects.labels.list(orgId),
      projects.agentSessions.claims(orgId, { limit: 200 }),
    ])
  // A failed claims read only hides the claim line; it never blocks the board.
  const claimsByIssue = new Map<string, IssueClaim[]>()
  for (const claim of claimsResult.data?.claims ?? [])
    claimsByIssue.set(claim.issueId, [
      ...(claimsByIssue.get(claim.issueId) ?? []),
      claim,
    ])
  const rows = (result.data?.data ?? [])
    .map((issue) =>
      claimsByIssue.has(issue.id)
        ? { ...issue, claims: claimsByIssue.get(issue.id) }
        : issue
    )
    .filter((issue) => display.showSubIssues || !issue.parentIssueId)
  const loadError =
    result.error ??
    statesResult.error ??
    members.error ??
    projectList.error ??
    labels.error
  const states = (statesResult.data?.data ?? []).map((state) => ({
    key: state.key,
    label: state.name,
  }))
  const boardProjects = (projectList.data?.data ?? []).map((project) => ({
    id: project.id,
    name: project.name,
  }))
  const groups =
    groupBy === 'none'
      ? []
      : createIssueGroups(rows, groupBy, members.labels).filter(
          (group) => display.showEmptyGroups || group.issues.length > 0
        )
  const visibleRows =
    groupBy === 'status' || groupBy === 'none'
      ? states.flatMap((state) =>
          rows.filter((issue) => issue.status === state.key)
        )
      : groups.flatMap((group) => group.issues)

  return (
    <IssueSelectionProvider visibleIds={visibleRows.map((issue) => issue.id)}>
      <div className="flex flex-col gap-3">
        <IssueBoardSelectAll ids={visibleRows.map((issue) => issue.id)} />
        {loadError ? (
          <Callout
            tone="negative"
            role="alert"
            label="Some board data could not be loaded"
          >
            {loadError.message}
          </Callout>
        ) : null}
        {groupBy === 'status' || groupBy === 'none' ? (
          <BoardDragBoard
            issues={[...rows]}
            states={states}
            issuesHref="/issues"
            userLabels={members.labels}
            currentUserId={userId}
            projects={boardProjects}
            properties={display.properties}
            showEmptyGroups={display.showEmptyGroups}
          />
        ) : (
          <ProjectsBoard
            groups={groups}
            issuesHref="/issues"
            assigneeLabels={members.labels}
            properties={display.properties}
            renderCard={(issue) => (
              <ProjectsBoardCard
                issue={issue}
                issuesHref="/issues"
                assigneeLabels={members.labels}
                properties={display.properties}
                actions={
                  <IssueActionsMenu
                    issue={issue}
                    issuesHref="/issues"
                    statuses={states}
                    projects={boardProjects}
                    currentUserId={userId}
                  />
                }
              />
            )}
          />
        )}
        <IssueSelectionBar>
          <IssueBulkActions
            issues={visibleRows}
            statuses={states}
            members={members.memberOptions ?? []}
            labels={labels.data?.data ?? []}
            projects={boardProjects}
            currentUserId={userId}
          />
        </IssueSelectionBar>
        <IssueSelectionCommands
          issues={visibleRows}
          projects={boardProjects}
          statuses={states}
          members={members.memberOptions ?? []}
          labels={labels.data?.data ?? []}
          currentUserId={userId}
        />
      </div>
    </IssueSelectionProvider>
  )
}
