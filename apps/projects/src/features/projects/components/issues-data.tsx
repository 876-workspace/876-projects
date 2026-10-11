import type { ListIssuesQuery } from '@876/projects/contracts'
import { createIssueGroups } from '@876/projects-ui/issue-grouping'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { IssuesTable } from '@/design-system/data/issues-table'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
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
        <ProjectsCard padding={false}>
          <IssuesTable
            issues={rows}
            issuesHref="/issues"
            showProject
            emptyTitle="No issues found"
            emptyDescription="Try adjusting the filters, or create a new issue."
          />
        </ProjectsCard>
      ) : groups.length === 0 ? (
        <ProjectsCard padding={false}>
          <IssuesTable
            issues={[]}
            issuesHref="/issues"
            showProject
            emptyTitle="No issues found"
            emptyDescription="Try adjusting the filters, or create a new issue."
          />
        </ProjectsCard>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <section key={group.key}>
              <div className="mb-2 flex items-center gap-2 px-1">
                <h2 className="text-fg text-[12.5px] font-medium">
                  {group.label}
                </h2>
                <span className="text-fg-muted text-[11.5px] tabular-nums">
                  {group.issues.length}
                </span>
              </div>
              <ProjectsCard padding={false}>
                <IssuesTable
                  issues={group.issues}
                  issuesHref="/issues"
                  showProject
                />
              </ProjectsCard>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
