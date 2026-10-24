import Link from 'next/link'
import type { CustomField, Issue } from '@876/projects/contracts'
import { formatDate } from '@876/projects-ui/format-date'
import { useId, type ReactNode } from 'react'

import { FactRail, FactRow } from '@/design-system/layout/detail-fact-rail'

function formatCustomFieldValue(
  value: Issue['customFields'][number]['value']
): string {
  if (value === null || value === '') return '—'
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—'
  return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)
}

function userLabel(
  userId: string | null,
  labels: Readonly<Record<string, string>>
): string {
  return userId ? (labels[userId] ?? 'Unknown member') : 'Not assigned'
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

/**
 * Projects-native issue facts rail. Replaces the shared IssueMetaRail.
 */
export function IssueMetaRail({
  issue,
  customFields = [],
  userLabels = {},
  projectHref,
  externalTracking = <span className="text-fg-muted">Not linked</span>,
}: {
  issue: Issue
  customFields?: readonly CustomField[]
  userLabels?: Readonly<Record<string, string>>
  projectHref?: string
  externalTracking?: ReactNode
}) {
  const typeName = issue.type?.name ?? issue.typeKey
  const typeValue = typeName
  const titleId = useId()
  const fieldLabels = new Map(
    customFields.map((field) => [field.id, field.label])
  )
  const project = projectHref ? (
    <Link
      href={projectHref}
      className="focus-visible:outline-info rounded-sm font-mono hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      {issue.projectKey}
    </Link>
  ) : (
    issue.projectKey || 'No project'
  )
  const assigneeName = userLabel(issue.assigneeUserId, userLabels)
  const assignee = issue.assigneeUserId ? (
    <span className="flex min-w-0 items-center justify-end gap-2">
      <span
        aria-hidden="true"
        className="bg-surface-2 text-fg-muted inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold"
      >
        {initials(assigneeName)}
      </span>
      <span className="min-w-0 truncate" title={assigneeName}>
        {assigneeName}
      </span>
    </span>
  ) : (
    <span className="text-fg-muted">Not assigned</span>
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
      issue.creatorActorType === 'agent'
        ? `${issue.creatorActorId ?? 'Agent'} (AI)`
        : issue.creatorActorType === 'system'
          ? (issue.creatorActorId ?? 'System')
          : issue.creatorUserId
            ? (userLabels[issue.creatorUserId] ?? issue.creatorUserId)
            : 'System',
    ],
    [
      'Due date',
      <span key="due-date">
        {formatDate(issue.dueDate)}
        {isOverdue ? <span className="text-bad ml-1">Overdue</span> : null}
      </span>,
    ],
    ['Estimate', issue.estimate === null ? '—' : `${issue.estimate} points`],
    ['Started', formatDate(issue.startedAt)],
    ['Type', typeValue],
    [
      'Labels',
      issue.labels.length ? (
        <span className="flex flex-wrap justify-end gap-x-2 gap-y-0.5">
          {issue.labels.map((label) => (
            <span
              key={label.id}
              className="text-fg-muted inline-flex items-center gap-1 text-[11px]"
            >
              <span
                aria-hidden="true"
                className="size-1 shrink-0 rounded-full"
                style={
                  label.color ? { backgroundColor: label.color } : undefined
                }
              />
              {label.name}
            </span>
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
    <section data-issue-details-card aria-labelledby={titleId}>
      <h2
        id={titleId}
        className="text-fg-muted mb-2 px-1 text-[11px] font-medium"
      >
        Details
      </h2>
      <FactRail>
        <dl>
          {rows.map(([label, value]) => (
            <FactRow key={label} label={label}>
              {value}
            </FactRow>
          ))}
        </dl>
      </FactRail>
    </section>
  )
}
