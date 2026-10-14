import { AppError } from '@876/ui/app-error'
import type { IssueStatus } from '@876/projects/contracts'
import type { IssueFilterStatus } from '@876/projects-ui/status-options'
import { IssuesList } from '@876/projects-ui/issue-list'

import { projects } from '@/lib/clients/projects'

/**
 * The issue states that count as Active: every configured nonterminal state,
 * so newly created backlog/todo work stays visible. Completed and canceled are
 * excluded. Unknown custom workflow states are surfaced through their own
 * exact-state filter instead of this aggregate.
 */
const ACTIVE_ISSUE_STATUSES: IssueStatus[] = [
  'backlog',
  'todo',
  'in-progress',
  'in-review',
]

/**
 * The data half of the Issues list, shared by every host.
 */
export async function IssuesData({
  organizationId,
  base,
  status,
}: {
  organizationId: string
  /** The host's Projects root, e.g. `/projects` or `/workspace/acme/projects`. */
  base: string
  /** The route's resolved filter, excluding the explicit `all` opt-out. */
  status?: Exclude<IssueFilterStatus, 'all'>
}) {
  const queryStatus: IssueStatus | IssueStatus[] | undefined =
    status === 'active' ? ACTIVE_ISSUE_STATUSES : status
  const result = await projects.issues.list(organizationId, {
    status: queryStatus,
    order: 'created',
  })

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {result.error ? (
        <AppError
          title="Some issue data could not be loaded"
          error={result.error}
          variant="banner"
          showCode
        />
      ) : null}
      <IssuesList
        issues={result.data?.data ?? []}
        issuesHref={`${base}/issues`}
        newIssueHref={`${base}/issues/new`}
      />
    </div>
  )
}
