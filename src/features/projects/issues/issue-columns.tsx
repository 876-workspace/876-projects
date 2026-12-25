'use client'

import Link from 'next/link'
import type { Issue } from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'

import { WorkItemIcon } from '@/components/patterns/work-item-icon'
import type { ViewTableColumn } from '@/design-system/data/table-view'
import { Badge } from '@/design-system/primitives/badge'
import { BoardClaim } from '@/features/fleet/board-claim'
import { formatDate } from '@/features/projects/format-date'
import { formatIssueStatus } from '@/features/projects/status-badges'
import {
  issuePriorityTone,
  issueStatusTone,
} from '@/features/projects/status-tones'
import { personLabel } from '@/lib/people/display'

import { issueHref } from './issue-collection'
import { projectName } from './issue-groups'
import type { IssueListReference } from './load-issue-reference'

const LINK =
  'rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)'
const NONE = <span className="text-fg-muted">—</span>

export function IssueStatusBadge({ issue }: { issue: Issue }) {
  return (
    <Badge tone={issueStatusTone(issue.state?.category ?? issue.status)}>
      {issue.state?.name ?? formatIssueStatus(issue.status)}
    </Badge>
  )
}

/** High and urgent stand out; the rest stay quiet. */
export function IssuePriorityText({ issue }: { issue: Issue }) {
  if (issue.priority === 'none') return NONE
  if (issue.priority === 'urgent' || issue.priority === 'high')
    return (
      <Badge variant="dot" tone={issuePriorityTone(issue.priority)}>
        {formatIssuePriority(issue.priority)}
      </Badge>
    )
  return (
    <span className="text-fg-muted">{formatIssuePriority(issue.priority)}</span>
  )
}

export function IssueLabels({ issue }: { issue: Issue }) {
  if (!issue.labels.length) return NONE
  return (
    <span className="text-fg-muted text-caption flex flex-wrap gap-x-2 gap-y-0.5">
      {issue.labels.map((label) => (
        <span key={label.id} className="inline-flex items-center gap-1">
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: label.color ?? 'currentColor' }}
          />
          {label.name}
        </span>
      ))}
    </span>
  )
}

/** The Issue's type, title and, while an agent works on it, who that is. */
export function IssueTitle({ issue, href }: { issue: Issue; href: string }) {
  return (
    <span className="flex min-w-0 items-start gap-2">
      <WorkItemIcon
        typeKey={issue.typeKey}
        typeName={issue.type?.name}
        workKind={issue.workKind}
        className="mt-0.5 mr-0 shrink-0"
      />
      <span className="-m-0.5 min-w-0 flex-1 overflow-hidden p-0.5 text-ellipsis">
        <Link href={href} className={`text-fg ${LINK}`}>
          {issue.title}
        </Link>
        <BoardClaim issue={issue} />
      </span>
    </span>
  )
}

/** How each column of an Issue list reads; the view says which ones show. */
export function issueColumns(
  { projects, userLabels }: Pick<IssueListReference, 'projects' | 'userLabels'>,
  hrefFor: (identifier: string) => string
): Record<string, ViewTableColumn<Issue>> {
  return {
    identifier: {
      cell: (issue) => (
        <Link
          href={hrefFor(issue.identifier)}
          className={`text-fg-muted hover:text-fg text-caption font-mono tabular-nums ${LINK}`}
        >
          {issue.identifier}
        </Link>
      ),
    },
    title: {
      cell: (issue) => (
        <IssueTitle issue={issue} href={hrefFor(issue.identifier)} />
      ),
    },
    status: { cell: (issue) => <IssueStatusBadge issue={issue} /> },
    priority: { cell: (issue) => <IssuePriorityText issue={issue} /> },
    assignee: {
      cell: (issue) =>
        issue.assigneeUserId
          ? personLabel(userLabels, issue.assigneeUserId, '')
          : NONE,
    },
    project: {
      cell: (issue) => (issue.projectId ? projectName(issue, projects) : NONE),
    },
    dueDate: {
      cell: (issue) =>
        issue.dueDate === null ? NONE : formatDate(issue.dueDate),
      cellClassName: 'tabular-nums',
    },
    estimate: {
      cell: (issue) => issue.estimate ?? NONE,
      cellClassName: 'tabular-nums',
    },
    labels: { cell: (issue) => <IssueLabels issue={issue} /> },
    parent: {
      cell: (issue) =>
        issue.parentIssueId ? (
          <Link href={issueHref(issue.parentIssueId)} className={LINK}>
            Parent issue
          </Link>
        ) : (
          NONE
        ),
    },
    subIssueProgress: {
      cell: (issue) =>
        issue.subIssueCount
          ? `${issue.subIssueCount} ${issue.subIssueCount === 1 ? 'sub-issue' : 'sub-issues'}`
          : NONE,
    },
    updated: {
      cell: (issue) => formatDate(issue.updatedAt),
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }
}
