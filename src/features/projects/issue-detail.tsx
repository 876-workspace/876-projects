import Link from 'next/link'
import type { CustomField, Issue, IssueEvent } from '@876/projects/contracts'
import { Badge } from '@/components/ui/components/badge'
import { buttonVariants } from '@/components/ui/components/button'
import { ArrowLeft, Clock, Pencil } from '@/components/ui/icons'
import { Markdown } from '@/components/ui/components/markdown'
import { Avatar, AvatarFallback } from '@/components/ui/components/avatar'
import { useId, type ReactNode } from 'react'

import { formatDate, formatDateTime } from './format-date.js'
import { IssuePriorityBadge } from './priority-badges.js'

export type IssueDetailHeaderProps = {
  issue: Issue
  editHref?: string
  actions?: ReactNode
  mobileActions?: ReactNode
  mobileOverflow?: ReactNode
  detailsTrigger?: ReactNode
  parentIssue?: Issue | null
  issuesHref?: string
  projectHref?: string
}
export type IssueDetailBodyProps = {
  issue: Issue
  subIssues?: readonly Issue[]
  editHref?: string
  acceptanceCriteria?: ReactNode
}
export type IssueMetaRailProps = {
  issue: Issue
  customFields?: readonly CustomField[]
  userLabels?: Readonly<Record<string, string>>
  projectHref?: string
  externalTracking?: ReactNode
}
export type IssueDetailProps = IssueDetailHeaderProps &
  IssueDetailBodyProps &
  IssueMetaRailProps

function formatEventType(type: string) {
  return type
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}
function formatCustomFieldValue(value: Issue['customFields'][number]['value']) {
  if (value === null || value === '') return '—'
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—'
  return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)
}
function userLabel(
  userId: string | null,
  labels: Readonly<Record<string, string>>
) {
  return userId ? (labels[userId] ?? 'Unknown member') : 'Not assigned'
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="876-card min-w-0 space-y-3 p-4 sm:p-5">
      <h2 className="876-section-title">{title}</h2>
      {children}
    </section>
  )
}

function Timeline({
  events,
  userLabels,
}: {
  events: readonly IssueEvent[]
  userLabels: Readonly<Record<string, string>>
}) {
  return (
    <ol
      aria-label="Activity timeline"
      className="border-border/70 space-y-0 border-l"
    >
      {events.map((event) => (
        <li
          key={event.id}
          className="relative grid gap-1 pb-5 pl-5 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
        >
          <span className="bg-primary border-background absolute top-1.5 -left-1.5 size-3 rounded-full border-2" />
          <p className="text-foreground min-w-0 text-sm">
            <span className="font-medium">
              {event.actorUserId
                ? (userLabels[event.actorUserId] ?? 'Unknown member')
                : 'System'}
            </span>{' '}
            {event.type === 'created' || event.type === 'issue_created' ? (
              'created this issue'
            ) : event.type === 'status_changed' &&
              event.fromValue &&
              event.toValue ? (
              <>
                moved this from{' '}
                <span className="font-medium">{event.fromValue}</span> to{' '}
                <span className="font-medium">{event.toValue}</span>
              </>
            ) : (
              formatEventType(event.type).toLowerCase()
            )}
          </p>
          <time
            className="text-muted-foreground text-xs sm:text-right"
            dateTime={new Date(event.createdAt * 1000).toISOString()}
          >
            {formatDateTime(event.createdAt)}
          </time>
        </li>
      ))}
    </ol>
  )
}

export function IssueDetailHeader({
  issue,
  editHref,
  actions,
  mobileActions,
  mobileOverflow,
  detailsTrigger,
  parentIssue,
  issuesHref = '/issues',
  projectHref,
}: IssueDetailHeaderProps) {
  return (
    <header className="876-detail-header-shell px-[var(--876-shell-gutter)] pt-2 pb-3 sm:pt-4">
      <div className="flex h-8 items-center justify-between sm:hidden">
        <Link
          href={issuesHref}
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[0.8125rem]"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Issues
        </Link>
        {mobileOverflow}
      </div>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-x-6 gap-y-3 sm:mt-2">
        <div className="min-w-0 flex-[1_1_28rem]">
          <h1
            title={issue.title}
            className="876-page-title line-clamp-3 text-[1.0625rem] leading-snug sm:text-xl sm:leading-7"
          >
            {issue.title}
          </h1>
          <div className="mt-2 flex min-h-6 flex-wrap items-center gap-1.5">
            <span className="text-muted-foreground font-mono text-xs">
              {issue.identifier}
            </span>
            {issue.priority !== 'none' && (
              <IssuePriorityBadge priority={issue.priority} showDot />
            )}
            <Badge
              variant="outline"
              style={
                issue.type?.color
                  ? {
                      borderColor: issue.type.color,
                      backgroundColor: `color-mix(in srgb, ${issue.type.color} 10%, transparent)`,
                    }
                  : undefined
              }
            >
              {issue.type?.name ?? issue.typeKey}
            </Badge>
            {parentIssue && (
              <Link
                href={`${issuesHref}/${encodeURIComponent(parentIssue.identifier)}`}
                className="text-info hidden max-w-[28ch] truncate text-xs hover:underline sm:inline"
              >
                Parent{' '}
                <span className="font-mono">{parentIssue.identifier}</span>
              </Link>
            )}
            <span className="ml-auto min-[901px]:hidden">{detailsTrigger}</span>
          </div>
        </div>
        {(actions || editHref) && (
          <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
            {actions}
            {editHref && (
              <Link
                href={editHref}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                <Pencil aria-hidden="true" className="size-4" />
                Edit
              </Link>
            )}
          </div>
        )}
        {mobileActions && (
          <div className="flex w-full min-w-0 items-center gap-1.5 sm:hidden">
            {mobileActions}
            {editHref && (
              <Link
                href={editHref}
                aria-label="Edit issue"
                title="Edit issue"
                className={buttonVariants({
                  variant: 'outline',
                  size: 'icon-lg',
                })}
              >
                <Pencil aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </div>
    </header>
  )
}

export function IssueDetailBody({
  issue,
  subIssues = [],
  editHref,
  acceptanceCriteria,
}: IssueDetailBodyProps) {
  const isContainer = (issue.type?.hierarchyLevel ?? 0) > 1
  const completed = subIssues.filter(
    (subIssue) => subIssue.state?.category === 'completed'
  ).length
  const active = subIssues.filter(
    (subIssue) => subIssue.state?.category === 'in-progress'
  ).length
  const blocked = subIssues.filter((subIssue) => subIssue.blocked).length
  const goalGroups = Array.from(
    subIssues.reduce((groups, subIssue) => {
      const goal = subIssue.goal?.name ?? 'No goal'
      const group = groups.get(goal) ?? []
      group.push(subIssue)
      groups.set(goal, group)
      return groups
    }, new Map<string, Issue[]>())
  )

  return (
    <div className="space-y-3 sm:space-y-4">
      {isContainer ? (
        <section
          aria-label="Container work summary"
          className="min-w-0 border-b border-[var(--876-surface-border)] pb-4 sm:pb-5"
        >
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="876-section-title">Progress</h2>
            <p className="text-muted-foreground text-sm tabular-nums">
              {subIssues.length
                ? `${completed} / ${subIssues.length} complete · ${Math.round((completed / subIssues.length) * 100)}%`
                : 'No child work yet'}
            </p>
          </div>
          {subIssues.length ? (
            <div
              role="progressbar"
              aria-label="Child work completed"
              aria-valuemin={0}
              aria-valuemax={subIssues.length}
              aria-valuenow={completed}
              className="bg-muted mt-2 h-2 overflow-hidden rounded-full"
            >
              <div
                className="bg-success h-full rounded-full"
                style={{ width: `${(completed / subIssues.length) * 100}%` }}
              />
            </div>
          ) : null}
          <ul className="text-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <li className="text-success">{completed} done</li>
            <li className="text-info">{active} active</li>
            {blocked ? (
              <li className="text-warning">{blocked} blocked</li>
            ) : null}
          </ul>
          {goalGroups.length ? (
            <div className="mt-4 space-y-1">
              <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                Child work by goal
              </h3>
              {goalGroups.map(([goal, items]) => (
                <details
                  key={goal}
                  className="group min-w-0 border-t py-2"
                >
                  <summary className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-sm [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 font-medium break-words">
                      {goal}
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs">
                      {
                        items.filter(
                          (item) => item.state?.category === 'completed'
                        ).length
                      }{' '}
                      / {items.length}
                    </span>
                  </summary>
                  <ul className="divide-y divide-[var(--876-surface-border)]">
                    {items.map((item) => (
                      <li key={item.id} className="min-w-0 py-2">
                        <Link
                          href={`/issues/${encodeURIComponent(item.identifier)}`}
                          title={`${item.identifier} — ${item.title}`}
                          className="flex min-h-10 min-w-0 items-center gap-2 text-sm hover:underline"
                        >
                          <span
                            aria-hidden="true"
                            className="size-2 shrink-0 rounded-full"
                            style={{
                              backgroundColor:
                                item.state?.color ?? 'var(--muted-foreground)',
                            }}
                          />
                          <span className="text-info shrink-0 font-mono text-xs">
                            {item.identifier}
                          </span>
                          <span className="line-clamp-2 min-w-0 flex-1 break-words">
                            {item.title}
                          </span>
                          <span className="text-muted-foreground shrink-0 text-xs">
                            {item.state?.name ?? item.status}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
      <details
        open
        className="group min-w-0 border-b border-[var(--876-surface-border)] pb-4 sm:pb-5"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
          <h2 className="876-section-title">Description</h2>
          <span className="text-info text-[0.8125rem] group-open:hidden">
            Expand
          </span>
          <span className="text-info hidden text-[0.8125rem] group-open:inline">
            Collapse
          </span>
        </summary>
        <div className="mt-3 max-w-[78ch] text-sm leading-6 break-words">
          {issue.description ? (
            <Markdown content={issue.description} />
          ) : (
            <p className="text-muted-foreground my-0">
              No description yet.{' '}
              {editHref ? (
                <Link href={editHref} className="text-info hover:underline">
                  Edit
                </Link>
              ) : null}
            </p>
          )}
        </div>
      </details>
      {acceptanceCriteria}
    </div>
  )
}

export function IssueActivityPanel({
  events,
  userLabels = {},
}: {
  events: readonly IssueEvent[]
  userLabels?: Readonly<Record<string, string>>
}) {
  return (
    <Section title="Activity">
      {events.length ? (
        <Timeline events={events} userLabels={userLabels} />
      ) : (
        <div className="text-muted-foreground flex items-center gap-2 text-sm">
          <Clock aria-hidden="true" className="size-4" />
          No activity yet.
        </div>
      )}
    </Section>
  )
}

export function IssueMetaRail({
  issue,
  customFields = [],
  userLabels = {},
  projectHref,
  externalTracking = <span className="text-muted-foreground">Not linked</span>,
}: IssueMetaRailProps) {
  const titleId = useId()
  const fieldLabels = new Map(
    customFields.map((field) => [field.id, field.label])
  )
  const project = projectHref ? (
    <Link
      href={projectHref}
      className="text-info font-mono text-xs hover:underline"
    >
      {issue.projectKey}
    </Link>
  ) : (
    issue.projectKey
  )
  const assigneeName = userLabel(issue.assigneeUserId, userLabels)
  const assignee = issue.assigneeUserId ? (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar size="sm" className="size-5">
        <AvatarFallback className="text-[0.625rem]">
          {assigneeName
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0])
            .join('')
            .toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0 truncate" title={assigneeName}>
        {assigneeName}
      </span>
    </span>
  ) : (
    <span className="text-muted-foreground">Not assigned</span>
  )
  const currentUtcDay = new Date().toISOString().slice(0, 10)
  const dueUtcDay = issue.dueDate
    ? new Date(issue.dueDate * 1000).toISOString().slice(0, 10)
    : null
  const isOverdue =
    dueUtcDay !== null &&
    dueUtcDay < currentUtcDay &&
    issue.state?.category !== 'completed'
  const rows: [string, ReactNode][] = [
    ['Project', project],
    ['Assignee', assignee],
    [
      'Creator',
      issue.creatorUserId
        ? (userLabels[issue.creatorUserId] ?? 'Unknown member')
        : 'Unknown member',
    ],
    [
      'Due date',
      <span key="due-date">
        {formatDate(issue.dueDate)}
        {isOverdue ? (
          <span className="text-destructive ml-1">Overdue</span>
        ) : null}
      </span>,
    ],
    ['Estimate', issue.estimate === null ? '—' : `${issue.estimate} points`],
    ['Started', formatDate(issue.startedAt)],
    ['Type', issue.type?.name ?? issue.typeKey],
    [
      'Labels',
      issue.labels.length ? (
        <span className="flex flex-wrap gap-1">
          {issue.labels.map((label) => (
            <Badge
              key={label.id}
              variant="outline"
              className="px-1.5 py-0 text-[0.6875rem]"
            >
              {label.name}
            </Badge>
          ))}
        </span>
      ) : (
        '—'
      ),
    ],
    ...issue.customFields.flatMap((field) => {
      const value = formatCustomFieldValue(field.value)
      return value === '—'
        ? []
        : [
            [fieldLabels.get(field.fieldId) ?? field.fieldKey, value] as [
              string,
              ReactNode,
            ],
          ]
    }),
    ['GitHub', externalTracking],
  ]
  return (
    <section
      data-issue-details-card
      className="876-card min-w-0 p-4"
      aria-labelledby={titleId}
    >
      <h2 id={titleId} className="876-section-title mb-3">
        Details
      </h2>
      <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="min-w-0 text-left break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export function IssueDetail(props: IssueDetailProps) {
  return (
    <div className="space-y-6">
      <IssueDetailHeader {...props} />
      <IssueDetailBody {...props} />
      <IssueMetaRail {...props} />
    </div>
  )
}
