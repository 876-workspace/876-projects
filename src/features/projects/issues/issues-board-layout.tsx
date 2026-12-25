'use client'

import type { Issue } from '@876/projects/contracts'

import { useResourceViewContext } from '@/design-system/views'
import { BoardDragBoard } from '@/features/projects/components/board-drag-board'
import { IssueBoardCard } from '@/features/projects/components/issue-board'
import { IssueBoardSelectAll } from '@/features/projects/components/issue-board-selection'

import { IssueRowMenu } from './issue-row-menu'
import { useIssuesContext } from './issues-context'
import { useIssueGroups } from './use-issue-groups'

/**
 * Issues by state, in columns. Grouping by another field draws a lane of
 * columns for each group.
 */
export function IssuesBoardLayout({
  issues,
  hasMore,
}: {
  issues: Issue[]
  /** More Issues match than a board loads. */
  hasMore: boolean
}) {
  const view = useResourceViewContext()
  const { reference } = useIssuesContext()
  const groups = useIssueGroups(issues)
  const lanes =
    view.activeGroupBy === 'status'
      ? null
      : groups?.filter((group) => group.rows.length > 0)
  const states = reference.statuses
  const known = new Set(states.map((state) => state.key))
  const shared = {
    states,
    userLabels: reference.userLabels,
    currentUserId: reference.currentUserId,
    projects: reference.projects,
    properties: view.activeColumns,
  }

  return (
    <div className="flex flex-col gap-3">
      <IssueBoardSelectAll ids={issues.map((issue) => issue.id)} />
      {hasMore ? (
        <p role="status" className="text-fg-muted text-small">
          Showing the first {issues.length} issues. Filter the board to see the
          rest.
        </p>
      ) : null}
      {lanes ? (
        <div className="min-w-0 md:overflow-x-auto" data-slot="board-swimlanes">
          <div className="flex flex-col gap-4 md:min-w-max">
            {lanes.map((lane) => (
              <section
                key={lane.key}
                aria-label={lane.valueLabel}
                className="border-line border-b pb-3"
              >
                <h2 className="text-fg text-body font-semibold">
                  {lane.valueLabel}
                  <span className="text-fg-muted ml-2 font-normal tabular-nums">
                    {lane.count}
                  </span>
                </h2>
                <BoardDragBoard
                  {...shared}
                  issues={lane.rows.filter((issue) => known.has(issue.status))}
                  sharedHorizontalScroll
                />
                <UnknownStates
                  issues={lane.rows.filter((issue) => !known.has(issue.status))}
                />
              </section>
            ))}
          </div>
        </div>
      ) : (
        <BoardDragBoard {...shared} issues={issues} />
      )}
    </div>
  )
}

/** Issues in a state this workspace no longer has. */
function UnknownStates({ issues }: { issues: readonly Issue[] }) {
  const view = useResourceViewContext()
  const { reference } = useIssuesContext()
  if (issues.length === 0) return null
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {issues.map((issue) => (
        <IssueBoardCard
          key={issue.id}
          issue={issue}
          assigneeLabels={reference.userLabels}
          properties={view.activeColumns}
          actions={<IssueRowMenu issue={issue} />}
        />
      ))}
    </div>
  )
}
