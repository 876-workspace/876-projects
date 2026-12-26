import { recordDisplayName } from '@/lib/records/display-name'
import Link from 'next/link'
import type { CustomField, Issue } from '@876/projects/contracts'
import { formatDate } from '@/features/projects/format-date'
import { personLabel } from '@/lib/people/display'
import {
  IssueAssigneeControl,
  IssueDueDateControl,
  IssueEstimateControl,
  IssueIntroducedInReleaseControl,
  IssueLabelsControl,
  IssuePriorityControl,
  IssueTypeControl,
  formatIntroducedInReleaseLabel,
  type IntroducedInReleaseOption,
} from '@/features/projects/components/issue-property-controls'
import { IssueDuplicateAction } from '@/features/projects/components/issue-duplicate-action'
import { IssueParentControl } from '@/features/projects/components/issue-parent-control'
import { useId, type ReactNode } from 'react'

import { Card, CardContent } from '@/design-system/data/card'
import { FactList, FactRow } from '@/design-system/data/fact-row'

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
  return personLabel(labels, userId, 'Not assigned')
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

export type IssueMetaRailEditable = {
  canEdit: boolean
  issueRef: string
  revision: number
  currentUserId: string
}

/**
 * Projects-native issue facts rail. Replaces the shared IssueMetaRail.
 */
export function IssueMetaRail({
  issue,
  parentIssue = null,
  customFields = [],
  userLabels = {},
  creatorAgentLabel = null,
  assigneeOptions = [],
  projectHref,
  releaseOptions = [],
  externalTracking = <span className="text-fg-muted">Not linked</span>,
  typeOptions = [],
  editable,
}: {
  issue: Issue
  parentIssue?: Issue | null
  customFields?: readonly CustomField[]
  userLabels?: Readonly<Record<string, string>>
  creatorAgentLabel?: string | null
  assigneeOptions?: readonly { userId: string; label: string }[]
  projectHref?: string
  releaseOptions?: readonly IntroducedInReleaseOption[]
  externalTracking?: ReactNode
  typeOptions?: readonly { key: string; name: string }[]
  editable?: IssueMetaRailEditable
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
        className="bg-filled text-fg-muted inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold"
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
  const rows: [string, ReactNode][] = [['Project', project]]
  if (editable)
    rows.push(
      [
        'Parent',
        <IssueParentControl
          key="parent"
          issueRef={editable.issueRef}
          issueId={issue.id}
          projectId={issue.projectId}
          revision={editable.revision}
          canEdit={editable.canEdit}
          parentIssue={parentIssue}
        />,
      ],
      [
        'Priority',
        <IssuePriorityControl
          key="priority"
          issueRef={editable.issueRef}
          revision={editable.revision}
          canEdit={editable.canEdit}
          priority={issue.priority}
        />,
      ]
    )
  if (editable?.canEdit)
    rows.push([
      'Duplicate',
      <IssueDuplicateAction key="duplicate" issue={issue} />,
    ])
  rows.push(
    [
      'Assignee',
      editable ? (
        <IssueAssigneeControl
          issueRef={editable.issueRef}
          revision={editable.revision}
          canEdit={editable.canEdit}
          assigneeUserId={issue.assigneeUserId}
          userLabels={userLabels}
          assigneeOptions={assigneeOptions}
          currentUserId={editable.currentUserId}
        />
      ) : (
        assignee
      ),
    ],
    [
      'Creator',
      issue.creatorActorType === 'agent'
        ? `${recordDisplayName(creatorAgentLabel, 'Agent', issue.creatorActorId)} (AI)`
        : issue.creatorActorType === 'system'
          ? issue.creatorActorId?.startsWith('automation:')
            ? 'Automation'
            : 'System'
          : personLabel(userLabels, issue.creatorUserId, 'System'),
    ],
    [
      'Due date',
      editable ? (
        <IssueDueDateControl
          issueRef={editable.issueRef}
          revision={editable.revision}
          canEdit={editable.canEdit}
          dueDate={issue.dueDate}
          stateCategory={issue.state?.category}
        />
      ) : (
        <span key="due-date">
          {formatDate(issue.dueDate)}
          {isOverdue ? <span className="text-bad ml-1">Overdue</span> : null}
        </span>
      ),
    ],
    [
      'Estimate',
      editable ? (
        <IssueEstimateControl
          issueRef={editable.issueRef}
          revision={editable.revision}
          canEdit={editable.canEdit}
          estimate={issue.estimate}
        />
      ) : issue.estimate === null ? (
        '—'
      ) : (
        `${issue.estimate} points`
      ),
    ],
    ['Started', formatDate(issue.startedAt)],
    [
      'Type',
      editable && typeOptions.length ? (
        <IssueTypeControl
          key="type"
          issueRef={editable.issueRef}
          revision={editable.revision}
          canEdit={editable.canEdit}
          typeKey={issue.typeKey}
          types={typeOptions}
        />
      ) : (
        typeValue
      ),
    ],
    ...(issue.typeKey === 'bug'
      ? [
          [
            // TODO(guidance): "Introduced in" fact label has no copy in guidance/ui-copy.md.
            'Introduced in',
            editable ? (
              <IssueIntroducedInReleaseControl
                key="introduced-in"
                issueRef={editable.issueRef}
                revision={editable.revision}
                canEdit={editable.canEdit}
                introducedInReleaseId={issue.introducedInReleaseId ?? null}
                releases={releaseOptions}
                projectId={issue.projectId}
              />
            ) : (
              (() => {
                const rel = releaseOptions.find(
                  (r) => r.id === issue.introducedInReleaseId
                )
                return rel ? (
                  <Link
                    href={`/projects/${rel.projectId}/releases/${rel.id}`}
                    className="focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {formatIntroducedInReleaseLabel(rel)}
                  </Link>
                ) : issue.introducedInReleaseId ? (
                  <span className="font-mono text-xs">
                    {issue.introducedInReleaseId}
                  </span>
                ) : (
                  '—'
                )
              })()
            ),
          ] as [string, ReactNode],
        ]
      : []),
    [
      'Labels',
      editable ? (
        <IssueLabelsControl
          issueRef={editable.issueRef}
          revision={editable.revision}
          canEdit={editable.canEdit}
          labels={issue.labels}
        />
      ) : issue.labels.length ? (
        <span className="flex flex-wrap justify-end gap-x-2 gap-y-0.5">
          {issue.labels.map((label) => (
            <span
              key={label.id}
              className="text-fg-muted text-caption inline-flex items-center gap-1"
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
    ['GitHub', externalTracking]
  )
  return (
    <section data-issue-details-card aria-labelledby={titleId}>
      <h2
        id={titleId}
        className="text-fg-muted text-caption mb-2 px-1 font-medium"
      >
        Details
      </h2>
      <aside className="min-w-0 lg:sticky lg:top-6 lg:w-[300px] lg:shrink-0 lg:self-start">
        <Card className="py-2">
          <CardContent>
            <FactList>
              {rows.map(([label, value]) => (
                <FactRow
                  key={label}
                  label={label}
                  value={value}
                  className="min-h-10"
                />
              ))}
            </FactList>
          </CardContent>
        </Card>
      </aside>
    </section>
  )
}
