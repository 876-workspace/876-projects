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
import { IssueBoardCard } from './issue-board.js'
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
  const isSwimlaneBoard = groupBy !== 'none' && groupBy !== 'status'
  const stateKeys = new Set(states.map(({ key }) => key))
  const populatedStates = new Set(rows.map(({ status }) => status))
  const laneStates = display.showEmptyGroups
    ? states
    : states.filter(({ key }) => populatedStates.has(key))
  const lanes = isSwimlaneBoard
    ? createIssueGroups(rows, groupBy, members.labels)
    : []
  const visibleRows = isSwimlaneBoard
    ? lanes.flatMap((lane) => lane.issues)
    : rows.filter(({ status }) => stateKeys.has(status))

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
        ) : lanes.length > 0 ? (
          <div
            className="min-w-0 md:overflow-x-auto"
            data-slot="board-swimlanes"
          >
            <div className="flex flex-col gap-4 md:min-w-max">
              {lanes.map((lane) => {
                const knownIssues = lane.issues.filter(({ status }) =>
                  stateKeys.has(status)
                )
                const unknownIssues = lane.issues.filter(
                  ({ status }) => !stateKeys.has(status)
                )
                return (
                  <section
                    key={lane.key}
                    aria-label={lane.label}
                    className="border-line border-b pb-3"
                  >
                    <h2 className="text-fg text-sm font-semibold">
                      {lane.label}
                      <span className="text-fg-muted ml-2 font-normal">
                        {lane.issues.length}
                      </span>
                    </h2>
                    <BoardDragBoard
                      issues={knownIssues}
                      states={states}
                      columnStateKeys={laneStates.map(({ key }) => key)}
                      issuesHref="/issues"
                      userLabels={members.labels}
                      currentUserId={userId}
                      projects={boardProjects}
                      properties={display.properties}
                      showEmptyGroups
                      sharedHorizontalScroll
                    />
                    {unknownIssues.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {unknownIssues.map((issue) => (
                          <IssueBoardCard
                            key={issue.id}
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
                        ))}
                      </div>
                    ) : null}
                  </section>
                )
              })}
            </div>
          </div>
        ) : (
          <p className="text-fg-muted text-sm">No issues match this board.</p>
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
