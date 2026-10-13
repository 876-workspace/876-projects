import type { ListIssuesQuery } from '@876/projects/contracts'
import { createIssueGroups } from '@876/projects-ui/issue-grouping'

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
      {groupBy === 'none' || groups.length === 0 ? (
        <>
          <IssuesTable
            issues={groupBy === 'none' ? rows : []}
            issuesHref="/issues"
            showProject
            emptyTitle="No issues found"
            emptyDescription="Try adjusting the filters, or create a new issue."
          />
          <p className="text-fg-muted border-line mt-2 border-t pt-2.5 text-[12px]">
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
                showProject
              />
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
