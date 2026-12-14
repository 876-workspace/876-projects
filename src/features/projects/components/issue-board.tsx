import Link from 'next/link'
import type { Issue, IssueDisplayProperty } from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'
import type { ReactNode } from 'react'

import { Badge } from '@/design-system/primitives/badge'
import { WorkItemIcon } from '@/components/patterns/work-item-icon'
import { WorkItemRow } from '@/components/patterns/work-item-row'
import { formatDate } from '@/features/projects/format-date'
import { toneForStateCategory } from '@/features/projects/status-tones'
import { BoardClaim } from '@/features/fleet/board-claim'
import { personLabel } from '@/lib/people/display'
import { IssueBoardSelection } from '@/features/projects/components/issue-board-selection'

/**
 * Issue board card: identifier, title, status/priority badge and assignee.
 * Built on Console tokens and `Badge`.
 */
export function IssueBoardCard({
  issue,
  issuesHref,
  footer,
  actions,
  assigneeLabels = {},
  properties,
}: {
  issue: Issue
  issuesHref: string
  footer?: ReactNode
  actions?: ReactNode
  assigneeLabels?: Readonly<Record<string, string>>
  properties?: readonly IssueDisplayProperty[]
}) {
  const visible = properties ? new Set(properties) : null
  const shows = (property: IssueDisplayProperty) =>
    visible ? visible.has(property) : false
  const href = `${issuesHref}/${encodeURIComponent(issue.identifier)}`
  return (
    <div className="border-line bg-raised rounded-row hover:border-line-strong min-w-0 border p-3 shadow-sm transition-colors">
      <div className="flex items-center gap-2">
        <IssueBoardSelection id={issue.id} identifier={issue.identifier} />
        {!visible || shows('identifier') ? (
          <span className="text-fg-muted text-caption font-mono">
            {issue.identifier}
          </span>
        ) : null}
        {!visible || shows('status') ? (
          <Badge
            variant="dot"
            tone={toneForStateCategory(issue.state?.category ?? issue.status)}
            className="text-caption ml-auto"
          >
            {issue.state?.name ?? issue.status}
          </Badge>
        ) : null}
        {actions}
      </div>
      <BoardClaim issue={issue} />
      <WorkItemRow
        className="mt-2"
        icon={
          <WorkItemIcon
            typeKey={issue.typeKey}
            typeName={issue.type?.name}
            workKind={issue.workKind}
            className="mr-0"
          />
        }
        title={
          <Link
            href={href}
            title={issue.title}
            className="text-fg text-body line-clamp-2 block rounded-sm leading-snug font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)"
          >
            {issue.title}
          </Link>
        }
        metadata={
          <>
            {(!visible || shows('priority')) && issue.priority !== 'none' ? (
              <Badge
                variant="dot"
                tone={
                  issue.priority === 'urgent'
                    ? 'negative'
                    : issue.priority === 'high'
                      ? 'warning'
                      : 'neutral'
                }
                className="text-caption"
              >
                {formatIssuePriority(issue.priority)}
              </Badge>
            ) : null}
            {visible && shows('project') ? (
              <span className="text-fg-muted text-caption truncate">
                {issue.projectKey || 'No project'}
              </span>
            ) : null}
            {visible && shows('dueDate') ? (
              <span className="text-fg-muted text-caption">
                <span className="sr-only">Due date: </span>
                {formatDate(issue.dueDate)}
              </span>
            ) : null}
            {visible && shows('estimate') ? (
              <span className="text-fg-muted text-caption">
                <span className="sr-only">Estimate: </span>
                {issue.estimate ?? '—'}
              </span>
            ) : null}
            {visible && shows('parent') && issue.parentIssueId ? (
              <span className="text-fg-muted text-caption truncate font-mono">
                {issue.parentIssueId}
              </span>
            ) : null}
            {visible && shows('subIssueProgress') ? (
              <span className="text-fg-muted text-caption">
                <span className="sr-only">Sub-issues: </span>
                {issue.subIssueCount ?? 0}
              </span>
            ) : null}
            {visible && shows('labels')
              ? issue.labels.map((label) => (
                  <span
                    key={label.id}
                    className="text-fg-muted text-caption flex min-w-0 items-center gap-1"
                  >
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: label.color ?? 'currentColor' }}
                    />
                    <span className="truncate">{label.name}</span>
                  </span>
                ))
              : null}
            {(!visible || shows('assignee')) && issue.assigneeUserId ? (
              <span
                className="text-fg-muted text-caption ml-auto max-w-[12ch] truncate"
                title={personLabel(
                  assigneeLabels,
                  issue.assigneeUserId,
                  'Unassigned'
                )}
              >
                {personLabel(
                  assigneeLabels,
                  issue.assigneeUserId,
                  'Unassigned'
                )}
              </span>
            ) : null}
            {visible && shows('updated') ? (
              <span className="text-fg-muted text-caption">
                <span className="sr-only">Updated: </span>
                {formatDate(issue.updatedAt)}
              </span>
            ) : null}
          </>
        }
        metadataClassName="mt-1.5 flex items-center gap-2"
      />
      {footer}
    </div>
  )
}

/** One flat board column: quiet heading, count pill, stacked cards. */
export function IssueBoardColumn({
  label,
  count,
  children,
  action,
}: {
  label: string
  count: number
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <section
      aria-label={label}
      className="bg-track rounded-row w-72 shrink-0 snap-start p-2.5"
    >
      <div className="flex h-8 items-center gap-2 px-1.5">
        <h3 className="text-fg text-small min-w-0 flex-1 truncate font-medium">
          {label}
        </h3>
        <span className="bg-raised text-fg-muted rounded-pill text-caption px-2 py-0.5 tabular-nums">
          {count}
        </span>
        {action}
      </div>
      <div className="mt-2 flex flex-col gap-2.5">{children}</div>
    </section>
  )
}

export type IssueBoardGroup = {
  key: string
  label: string
  issues: readonly Issue[]
}

export type IssueBoardProps = {
  groups: readonly IssueBoardGroup[]
  issuesHref: string
  renderCard?: (issue: Issue) => ReactNode
  assigneeLabels?: Readonly<Record<string, string>>
  properties?: readonly IssueDisplayProperty[]
}

function boardCard(
  issue: Issue,
  {
    issuesHref,
    renderCard,
    assigneeLabels = {},
    properties,
  }: IssueBoardProps
): ReactNode {
  return renderCard ? (
    renderCard(issue)
  ) : (
    <IssueBoardCard
      issue={issue}
      issuesHref={issuesHref}
      assigneeLabels={assigneeLabels}
      properties={properties}
    />
  )
}

/** Horizontal snap columns for desktop viewports. */
export function IssueBoardColumns(props: IssueBoardProps) {
  const { groups } = props
  return (
    <div className="relative -mx-1 hidden [scrollbar-width:none] snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 md:flex [&::-webkit-scrollbar]:hidden">
      {groups.map((group) => (
        <IssueBoardColumn
          key={group.key}
          label={group.label}
          count={group.issues.length}
        >
          {group.issues.length === 0 ? (
            <p className="text-fg-muted px-1.5 py-2 text-xs">No items</p>
          ) : (
            group.issues.map((issue) => (
              <div key={issue.id}>{boardCard(issue, props)}</div>
            ))
          )}
        </IssueBoardColumn>
      ))}
    </div>
  )
}

/** Stacked groups for phone viewports. */
export function IssueBoardStacked(props: IssueBoardProps) {
  const { groups } = props
  return (
    <div className="flex flex-col gap-5">
      {groups.map((group) => (
        <section key={group.key} aria-label={group.label}>
          <div className="mb-2 flex items-center gap-2 px-1">
            <h3 className="text-fg text-small font-medium">{group.label}</h3>
            <span className="text-fg-muted text-caption tabular-nums">
              {group.issues.length}
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            {group.issues.length === 0 ? (
              <p className="text-fg-muted px-1 py-2 text-xs">No items</p>
            ) : (
              group.issues.map((issue) => (
                <div key={issue.id}>{boardCard(issue, props)}</div>
              ))
            )}
          </div>
        </section>
      ))}
    </div>
  )
}

/**
 * Issue board: horizontal snap columns on desktop, stacked groups on phones.
 */
export function IssueBoard(props: IssueBoardProps) {
  const { groups } = props
  if (groups.length === 0) {
    return (
      <p className="text-fg-muted text-small">
        No work items match these filters.
      </p>
    )
  }
  return (
    <>
      <div className="hidden md:block">
        <IssueBoardColumns {...props} />
      </div>
      <div className="md:hidden">
        <IssueBoardStacked {...props} />
      </div>
    </>
  )
}
