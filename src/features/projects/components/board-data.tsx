import type {
  IssueDisplayState,
  ListIssuesQuery,
} from '@876/projects/contracts'
import { DEFAULT_ISSUE_DISPLAY } from '@876/projects/contracts'
import { createIssueGroups } from '@/features/projects/issue-grouping'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsBoard } from '@/design-system/data/projects-board'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import type { IssueGroupBy } from '@/types/issues'

import { BoardDragBoard } from './board-drag-board.js'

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
  const [result, statesResult, members] = await Promise.all([
    projects.issues.list(orgId, { ...query, limit: 100 }),
    projects.workflowStates.list(orgId),
    loadMemberLabels(orgId),
  ])
  const rows = (result.data?.data ?? []).filter(
    (issue) => display.showSubIssues || !issue.parentIssueId
  )
  const loadError = result.error ?? statesResult.error ?? members.error
  const states = (statesResult.data?.data ?? []).map((state) => ({
    key: state.key,
    label: state.name,
  }))
  const groups =
    groupBy === 'none'
      ? []
      : createIssueGroups(rows, groupBy, members.labels).filter(
          (group) => display.showEmptyGroups || group.issues.length > 0
        )

  return (
    <div className="flex flex-col gap-3">
      {loadError ? (
        <ProjectsNotice
          title="Some board data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      {groupBy === 'status' || groupBy === 'none' ? (
        <BoardDragBoard
          issues={[...rows]}
          states={states}
          issuesHref="/issues"
          userLabels={members.labels}
          currentUserId={userId}
          properties={display.properties}
          showEmptyGroups={display.showEmptyGroups}
        />
      ) : (
        <ProjectsBoard
          groups={groups}
          issuesHref="/issues"
          assigneeLabels={members.labels}
          properties={display.properties}
        />
      )}
    </div>
  )
}
