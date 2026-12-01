import Link from 'next/link'
import type { Issue, IssueDisplayProperty } from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'
import type { ReactNode } from 'react'

import {
  StatusDot,
  toneForStateCategory,
} from '@/design-system/data/status-dot'
import { WorkItemIcon } from '@/design-system/data/work-item-icon'
import { WorkItemRow } from '@/design-system/data/work-item-row'
import { formatDate } from '@/features/projects/format-date'
import { BoardClaim } from '@/features/fleet/board-claim'
import { personLabel } from '@/lib/people/display'
import { IssueBoardSelection } from '@/features/projects/components/issue-board-selection'

/**
 * Projects-native board card: identifier, title, quiet status/priority
 * and assignee. Compact, low shadow, border-led.
 */
export function ProjectsBoardCard({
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
    <div className="border-line bg-surface rounded-tile hover:border-line-strong min-w-0 border p-3 shadow-sm transition-colors">
      <div className="flex items-center gap-2">
        <IssueBoardSelection id={issue.id} identifier={issue.identifier} />
        {!visible || shows('identifier') ? (
          <span className="text-fg-muted text-caption font-mono">
            {issue.identifier}
          </span>
        ) : null}
        {!visible || shows('status') ? (
          <StatusDot
            tone={toneForStateCategory(issue.state?.category ?? issue.status)}
            className="text-caption ml-auto"
          >
            {issue.state?.name ?? issue.status}
          </StatusDot>
        ) : null}
        {actions}
      </div>
      <BoardClaim issue={issue} />
      <WorkItemRow
        className="mt-2"
        icon={
          <WorkItemIcon
            typeKey={issue.typeKey}
            workKind={issue.workKind}
            className="mr-0"
          />
        }
        title={
          <Link
            href={href}
            title={issue.title}
            className="focus-visible:outline-info text-fg text-body line-clamp-2 block rounded-sm leading-snug font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {issue.title}
          </Link>
        }
        metadata={
          <>
            {(!visible || shows('priority')) && issue.priority !== 'none' ? (
              <StatusDot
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
              </StatusDot>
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

/**
 * One flat board column: quiet heading, tiny count, stacked cards.
 */
export function ProjectsBoardColumn({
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
      className="bg-sunken rounded-tile w-72 shrink-0 snap-start p-2.5"
    >
      <div className="flex h-8 items-center gap-2 px-1.5">
        <h3 className="text-fg text-small min-w-0 flex-1 truncate font-medium">
          {label}
        </h3>
        <span className="bg-surface text-fg-muted rounded-pill text-caption px-2 py-0.5 tabular-nums">
          {count}
        </span>
        {action}
      </div>
      <div className="mt-2 flex flex-col gap-2.5">{children}</div>
    </section>
  )
}

export type ProjectsBoardGroup = {
  key: string
  label: string
  issues: readonly Issue[]
}

export type ProjectsBoardProps = {
  groups: readonly ProjectsBoardGroup[]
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
  }: ProjectsBoardProps
): ReactNode {
  return renderCard ? (
    renderCard(issue)
  ) : (
    <ProjectsBoardCard
      issue={issue}
      issuesHref={issuesHref}
      assigneeLabels={assigneeLabels}
      properties={properties}
    />
  )
}

/** Horizontal snap columns. Callers show this on desktop viewports. */
export function ProjectsBoardColumns(props: ProjectsBoardProps) {
  const { groups } = props
  return (
    <div className="projects-no-scrollbar relative -mx-1 hidden snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 sm:flex">
      {groups.map((group) => (
        <ProjectsBoardColumn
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
        </ProjectsBoardColumn>
      ))}
    </div>
  )
}

/** Stacked groups. Callers show this on phone viewports. */
export function ProjectsBoardStacked(props: ProjectsBoardProps) {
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
 * Projects-native board: horizontal snap columns on desktop, stacked
 * groups on phones. Replaces the shared IssueBoard on this route.
 */
export function ProjectsBoard(props: ProjectsBoardProps) {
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
      <div className="hidden sm:block">
        <ProjectsBoardColumns {...props} />
      </div>
      <div className="sm:hidden">
        <ProjectsBoardStacked {...props} />
      </div>
    </>
  )
}
