import type { ListIssuesQuery } from '@876/projects/contracts'
import { createIssueGroups } from '@876/projects-ui/issue-grouping'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { IssuesTable } from '@/design-system/data/issues-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import type { IssueGroupBy } from '@/types/issues'

export async function IssuesData({
  query,
  groupBy,
}: {
  query: ListIssuesQuery
  groupBy: IssueGroupBy
}) {
  const { orgId } = await requireProjectsContext()
  const [result, members] = await Promise.all([
    projects.issues.list(orgId, query),
    loadMemberLabels(orgId),
  ])
  const rows = result.data?.data ?? []
  const loadError = result.error ?? members.error
  const groups =
    groupBy === 'none' ? [] : createIssueGroups(rows, groupBy, members.labels)

  return (
    <div className="flex flex-col gap-3">
      {loadError ? (
        <ProjectsNotice
          title="Some issue data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      {groupBy === 'none' ? (
        <ProjectsTableCard
          title="Issues"
          footer={`${rows.length} issues in this view`}
        >
          <IssuesTable
            issues={rows}
            issuesHref="/issues"
            showProject
            emptyTitle="No issues found"
            emptyDescription="Try adjusting the filters, or create a new issue."
          />
        </ProjectsTableCard>
      ) : groups.length === 0 ? (
        <ProjectsTableCard title="Issues" footer="0 issues in this view">
          <IssuesTable
            issues={[]}
            issuesHref="/issues"
            showProject
            emptyTitle="No issues found"
            emptyDescription="Try adjusting the filters, or create a new issue."
          />
        </ProjectsTableCard>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <ProjectsTableCard
              key={group.key}
              title={group.label}
              description={`${group.issues.length} issues`}
            >
              <IssuesTable
                issues={group.issues}
                issuesHref="/issues"
                showProject
              />
            </ProjectsTableCard>
          ))}
        </div>
      )}
    </div>
  )
}
