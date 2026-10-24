import Link from 'next/link'
import type { Issue } from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'
import { formatDate } from '@876/projects-ui/format-date'
import { formatIssueStatus } from '@876/projects-ui/status-badges'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { WorkItemIcon } from '@/design-system/data/work-item-icon'
import { WorkItemRow } from '@/design-system/data/work-item-row'
import {
  StatusChip,
  StatusDot,
  type StatusTone,
} from '@/design-system/data/status-dot'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'

function statusTone(status: string): StatusTone {
  switch (status) {
    case 'completed':
    case 'done':
      return 'positive'
    case 'started':
    case 'in-progress':
    case 'in-review':
      return 'info'
    default:
      return 'neutral'
  }
}

function priorityTone(priority: string): StatusTone {
  switch (priority) {
    case 'urgent':
      return 'negative'
    case 'high':
      return 'warning'
    default:
      return 'neutral'
  }
}

/**
 * Projects-native issues table: identifier, quiet title, dot statuses.
 * Used by record work regions and (with project column) list routes.
 */
export function IssuesTable({
  issues,
  issuesHref,
  showProject = false,
  userLabels = {},
  emptyTitle = 'No issues yet',
  emptyDescription,
  emptyAction,
}: {
  issues: readonly Issue[]
  issuesHref: string
  userLabels?: Readonly<Record<string, string>>
  showProject?: boolean
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: React.ReactNode
}) {
  const columns = [
    { key: 'identifier', header: 'ID' },
    { key: 'title', header: 'Title' },
    { key: 'status', header: 'Status' },
    { key: 'priority', header: 'Priority' },
    ...(showProject ? [{ key: 'project', header: 'Project' }] : []),
    { key: 'assignee', header: 'Assignee' },
    { key: 'updated', header: 'Updated' },
  ]
  const colSpan = columns.length

  return (
    <>
      <div className="hidden min-w-0 overflow-x-auto sm:block">
        <ProjectsTable caption="Issues" columns={columns}>
          {issues.length === 0 ? (
            <ProjectsTableEmpty
              colSpan={colSpan}
              title={emptyTitle}
              description={emptyDescription}
              action={emptyAction}
            />
          ) : (
            issues.map((issue) => (
              <ProjectsTableRow
                key={issue.id}
                href={`${issuesHref}/${issue.identifier}`}
              >
                <td className="text-caption font-mono whitespace-nowrap tabular-nums">
                  <Link
                    href={`${issuesHref}/${issue.identifier}`}
                    className="focus-visible:outline-info text-fg-muted hover:text-fg rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {issue.identifier}
                  </Link>
                </td>
                <td>
                  <WorkItemRow
                    icon={
                      <WorkItemIcon
                        typeKey={issue.typeKey}
                        workKind={issue.workKind}
                        className="mr-0"
                      />
                    }
                    title={
                      <Link
                        href={`${issuesHref}/${issue.identifier}`}
                        className="focus-visible:outline-info text-fg text-body block max-w-[60ch] min-w-0 truncate rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        {issue.title}
                      </Link>
                    }
                    metadata={
                      issue.labels && issue.labels.length > 0 ? (
                        <>
                          {issue.labels.map((label) => (
                            <span
                              key={label.id}
                              className="text-fg-muted text-caption inline-flex items-center gap-1"
                            >
                              <span
                                aria-hidden="true"
                                className="size-1 shrink-0 rounded-full"
                                style={
                                  label.color
                                    ? { backgroundColor: label.color }
                                    : undefined
                                }
                              />
                              {label.name}
                            </span>
                          ))}
                        </>
                      ) : null
                    }
                    metadataClassName="flex flex-wrap gap-x-2 gap-y-0.5"
                  />
                </td>
                <td>
                  <StatusChip
                    tone={statusTone(issue.state?.category ?? issue.status)}
                  >
                    {issue.state?.name ?? formatIssueStatus(issue.status)}
                  </StatusChip>
                </td>
                <td>
                  <StatusDot tone={priorityTone(issue.priority)}>
                    {formatIssuePriority(issue.priority)}
                  </StatusDot>
                </td>
                {showProject ? (
                  <td className="text-fg-muted font-mono text-[11.5px]">
                    {issue.projectKey || 'No project'}
                  </td>
                ) : null}
                <td className="text-fg-muted text-xs">
                  {issue.assigneeUserId ? (
                    <span className="font-mono">
                      {userLabels[issue.assigneeUserId] ?? issue.assigneeUserId}
                    </span>
                  ) : (
                    <span className="text-fg-subtle">—</span>
                  )}
                </td>
                <td className="projects-numeric text-fg-muted text-xs">
                  {formatDate(issue.updatedAt)}
                </td>
              </ProjectsTableRow>
            ))
          )}
        </ProjectsTable>
      </div>
      <div className="sm:hidden">
        {issues.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 px-4 py-12 text-center">
            <p className="text-fg text-[13px] font-medium">{emptyTitle}</p>
            {emptyDescription ? (
              <p className="text-fg-muted text-xs">{emptyDescription}</p>
            ) : null}
            {emptyAction ? <div className="mt-2.5">{emptyAction}</div> : null}
          </div>
        ) : (
          issues.map((issue) => (
            <Link
              key={issue.id}
              href={`${issuesHref}/${issue.identifier}`}
              className="border-line focus-visible:outline-info block border-b px-4 py-3 last:border-b-0 focus-visible:outline-2 focus-visible:-outline-offset-2"
            >
              <WorkItemRow
                icon={
                  <WorkItemIcon
                    typeKey={issue.typeKey}
                    workKind={issue.workKind}
                    className="mr-0"
                  />
                }
                title={issue.title}
                titleClassName="text-fg truncate text-[13px] font-medium"
                metadata={`${issue.identifier} · ${issue.state?.name ?? formatIssueStatus(issue.status)} · ${formatIssuePriority(issue.priority)}`}
                metadataClassName="text-fg-muted truncate text-[11.5px]"
              />
            </Link>
          ))
        )}
      </div>
    </>
  )
}
