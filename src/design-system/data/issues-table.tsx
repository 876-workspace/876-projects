'use client'

import Link from 'next/link'
import {
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import type { Issue, IssueDisplayProperty } from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'
import {
  IssueActionsMenu,
  type IssueActionsConfig,
} from '@/features/projects/components/issue-actions-menu'
import { useOptimisticIssues } from '@/features/projects/issue-optimistic'
import { useIssueSelectionOptional } from '@/features/projects/issue-selection'
import { formatDate } from '@/features/projects/format-date'
import { formatIssueStatus } from '@/features/projects/status-badges'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { WorkItemIcon } from '@/design-system/data/work-item-icon'
import { WorkItemRow } from '@/design-system/data/work-item-row'
import { StatusChip, StatusDot } from '@/design-system/data/status-dot'
import {
  issuePriorityTone,
  issueStatusTone,
} from '@/design-system/data/status-tones'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import { isEditableTarget } from '@/design-system/overlays/projects-command-menu'

/**
 * Projects-native issues table: identifier, quiet title, dot statuses.
 * Used by record work regions and (with project column) list routes.
 */
export function IssuesTable({
  issues: serverIssues,
  issuesHref,
  showProject = false,
  userLabels = {},
  emptyTitle = 'No issues yet',
  emptyDescription,
  emptyAction,
  selectable = false,
  actions,
  properties,
}: {
  issues: readonly Issue[]
  issuesHref: string
  userLabels?: Readonly<Record<string, string>>
  showProject?: boolean
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: React.ReactNode
  selectable?: boolean
  actions?: IssueActionsConfig
  properties?: readonly IssueDisplayProperty[]
}) {
  const issues = useOptimisticIssues(serverIssues)
  const visible = new Set<IssueDisplayProperty>(
    properties ?? [
      'identifier',
      'status',
      'priority',
      ...(showProject ? (['project'] as const) : []),
      'assignee',
      'updated',
    ]
  )
  const legacyProperties = properties === undefined
  const selection = useIssueSelectionOptional()
  const activeSelection = selectable ? selection : null
  const orderedIds = issues.map((issue) => issue.id)
  const selectedCount = activeSelection
    ? orderedIds.filter((id) => activeSelection.selectedIds.has(id)).length
    : 0
  const allSelected =
    orderedIds.length > 0 && selectedCount === orderedIds.length
  const [mobileSelecting, setMobileSelecting] = useState(false)
  const [openMenu, setOpenMenu] = useState<{
    id: string
    scope: 'desktop' | 'mobile'
  } | null>(null)

  function selectCheckbox(
    event: ReactMouseEvent<HTMLInputElement>,
    id: string
  ) {
    if (!activeSelection) return
    event.stopPropagation()
    if (event.shiftKey) activeSelection.selectRange(id, orderedIds)
    else activeSelection.toggle(id)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!activeSelection) return
    if (event.key === 'Escape') {
      event.preventDefault()
      activeSelection.clear()
      return
    }
    if (isEditableTarget(event.target)) return
    const target = event.target instanceof Element ? event.target : null
    if (!target) return

    if (
      (event.key === 'x' || event.key === 'X') &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      const row = target.closest<HTMLTableRowElement>('tr[data-issue-id]')
      const id = row?.dataset.issueId
      if (!row || row !== event.target || !id) return
      event.preventDefault()
      activeSelection.toggle(id)
      return
    }

    const table = event.currentTarget.querySelector('table')
    if (!table?.contains(target)) return

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault()
      activeSelection.selectAll(orderedIds)
      return
    }

    if (
      event.shiftKey &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp')
    ) {
      const row = target.closest<HTMLTableRowElement>('tr[data-issue-id]')
      if (!row) return
      const rows = Array.from(
        row
          .closest('tbody')
          ?.querySelectorAll<HTMLTableRowElement>('tr[data-issue-id]') ?? []
      )
      const index = rows.indexOf(row)
      const next = rows[index + (event.key === 'ArrowDown' ? 1 : -1)]
      const id = next?.dataset.issueId
      if (!next || !id) return
      event.preventDefault()
      activeSelection.selectRange(id, orderedIds)
      next.focus()
    }
  }

  const columns = [
    ...(activeSelection
      ? [
          {
            key: 'select',
            header: (
              <input
                type="checkbox"
                aria-label="Select all issues"
                checked={allSelected}
                readOnly
                ref={(node) => {
                  if (node)
                    node.indeterminate = selectedCount > 0 && !allSelected
                }}
                onClick={() => {
                  if (allSelected) activeSelection.clear()
                  else activeSelection.selectAll(orderedIds)
                }}
                className="accent-primary size-4 cursor-pointer align-middle"
              />
            ),
          },
        ]
      : []),
    ...(visible.has('identifier') ? [{ key: 'identifier', header: 'ID' }] : []),
    { key: 'title', header: 'Title' },
    ...(visible.has('status') ? [{ key: 'status', header: 'Status' }] : []),
    ...(visible.has('priority')
      ? [{ key: 'priority', header: 'Priority' }]
      : []),
    ...(visible.has('project') ? [{ key: 'project', header: 'Project' }] : []),
    ...(visible.has('assignee')
      ? [{ key: 'assignee', header: 'Assignee' }]
      : []),
    ...(visible.has('dueDate') ? [{ key: 'dueDate', header: 'Due' }] : []),
    ...(visible.has('estimate')
      ? [{ key: 'estimate', header: 'Estimate' }]
      : []),
    ...(visible.has('labels') ? [{ key: 'labels', header: 'Labels' }] : []),
    ...(visible.has('parent') ? [{ key: 'parent', header: 'Parent' }] : []),
    ...(visible.has('subIssueProgress')
      ? [{ key: 'subIssueProgress', header: 'Sub-issues' }]
      : []),
    ...(visible.has('updated') ? [{ key: 'updated', header: 'Updated' }] : []),
    ...(actions ? [{ key: 'actions', header: '', ariaLabel: 'Actions' }] : []),
  ]
  const colSpan = columns.length

  return (
    <div data-slot="issues-table" onKeyDown={handleKeyDown}>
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
            issues.map((issue) => {
              const selected = activeSelection?.selectedIds.has(issue.id)
              return (
                <ProjectsTableRow
                  key={issue.id}
                  href={`${issuesHref}/${issue.identifier}`}
                  issueId={activeSelection ? issue.id : undefined}
                  selected={selectable ? Boolean(selected) : undefined}
                  onContextMenu={
                    actions
                      ? (event) => {
                          event.preventDefault()
                          setOpenMenu({ id: issue.id, scope: 'desktop' })
                        }
                      : undefined
                  }
                  onFocus={
                    activeSelection
                      ? () => activeSelection.highlight(issue.id)
                      : undefined
                  }
                >
                  {activeSelection ? (
                    <td className="w-10 pr-0">
                      <input
                        type="checkbox"
                        aria-label={`Select ${issue.identifier}`}
                        checked={Boolean(selected)}
                        readOnly
                        onClick={(event) => selectCheckbox(event, issue.id)}
                        className="accent-primary size-4 cursor-pointer"
                      />
                    </td>
                  ) : null}
                  {visible.has('identifier') ? (
                    <td className="text-caption font-mono whitespace-nowrap tabular-nums">
                      <Link
                        href={`${issuesHref}/${issue.identifier}`}
                        className="focus-visible:outline-info text-fg-muted hover:text-fg rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        {issue.identifier}
                      </Link>
                    </td>
                  ) : null}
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
                        legacyProperties &&
                        issue.labels &&
                        issue.labels.length > 0 ? (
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
                  {visible.has('status') ? (
                    <td>
                      <StatusChip
                        tone={issueStatusTone(
                          issue.state?.category ?? issue.status
                        )}
                      >
                        {issue.state?.name ?? formatIssueStatus(issue.status)}
                      </StatusChip>
                    </td>
                  ) : null}
                  {visible.has('priority') ? (
                    <td>
                      <StatusDot tone={issuePriorityTone(issue.priority)}>
                        {formatIssuePriority(issue.priority)}
                      </StatusDot>
                    </td>
                  ) : null}
                  {visible.has('project') ? (
                    <td className="text-fg-muted text-caption font-mono">
                      {issue.projectKey || 'No project'}
                    </td>
                  ) : null}
                  {visible.has('assignee') ? (
                    <td className="text-fg-muted text-xs">
                      {issue.assigneeUserId ? (
                        <span className="font-mono">
                          {userLabels[issue.assigneeUserId] ??
                            issue.assigneeUserId}
                        </span>
                      ) : (
                        <span className="text-fg-subtle">—</span>
                      )}
                    </td>
                  ) : null}
                  {visible.has('dueDate') ? (
                    <td className="projects-numeric text-fg-muted text-xs">
                      {formatDate(issue.dueDate)}
                    </td>
                  ) : null}
                  {visible.has('estimate') ? (
                    <td className="projects-numeric text-fg-muted text-xs">
                      {issue.estimate ?? '—'}
                    </td>
                  ) : null}
                  {visible.has('labels') ? (
                    <td className="text-fg-muted text-xs">
                      {issue.labels?.length ? (
                        <span className="flex flex-wrap gap-x-2 gap-y-0.5">
                          {issue.labels.map((label) => (
                            <span
                              key={label.id}
                              className="inline-flex items-center gap-1"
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
                        </span>
                      ) : (
                        <span className="text-fg-subtle">—</span>
                      )}
                    </td>
                  ) : null}
                  {visible.has('parent') ? (
                    <td className="text-fg-muted text-caption font-mono">
                      {issue.parentIssueId ?? '—'}
                    </td>
                  ) : null}
                  {visible.has('subIssueProgress') ? (
                    <td className="projects-numeric text-fg-muted text-xs">
                      {issue.subIssueCount ?? 0}
                    </td>
                  ) : null}
                  {visible.has('updated') ? (
                    <td className="projects-numeric text-fg-muted text-xs">
                      {formatDate(issue.updatedAt)}
                    </td>
                  ) : null}
                  {actions ? (
                    <td className="text-right">
                      <IssueActionsMenu
                        issue={issue}
                        issuesHref={issuesHref}
                        statuses={actions.statuses}
                        projects={actions.projects}
                        currentUserId={actions.currentUserId}
                        open={
                          openMenu?.scope === 'desktop' &&
                          openMenu.id === issue.id
                        }
                        onOpenChange={(open) =>
                          setOpenMenu(
                            open ? { id: issue.id, scope: 'desktop' } : null
                          )
                        }
                      />
                    </td>
                  ) : null}
                </ProjectsTableRow>
              )
            })
          )}
        </ProjectsTable>
      </div>
      <div className="sm:hidden">
        {activeSelection && issues.length > 0 ? (
          <div className="flex justify-end px-4 pb-1">
            <button
              type="button"
              aria-expanded={mobileSelecting}
              onClick={() => setMobileSelecting((current) => !current)}
              className="text-fg-muted hover:text-fg focus-visible:outline-info text-caption rounded-sm py-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {mobileSelecting ? 'Done' : 'Select'}
            </button>
          </div>
        ) : null}
        {issues.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 px-4 py-12 text-center">
            <p className="text-fg text-small font-medium">{emptyTitle}</p>
            {emptyDescription ? (
              <p className="text-fg-muted text-xs">{emptyDescription}</p>
            ) : null}
            {emptyAction ? <div className="mt-2.5">{emptyAction}</div> : null}
          </div>
        ) : (
          issues.map((issue) => {
            const selected = activeSelection?.selectedIds.has(issue.id)
            return (
              <div
                key={issue.id}
                onContextMenu={
                  actions
                    ? (event) => {
                        event.preventDefault()
                        setOpenMenu({ id: issue.id, scope: 'mobile' })
                      }
                    : undefined
                }
                className="border-line flex items-center gap-1 border-b pr-2 last:border-b-0"
              >
                {activeSelection && mobileSelecting ? (
                  <input
                    type="checkbox"
                    aria-label={`Select ${issue.identifier}`}
                    checked={Boolean(selected)}
                    readOnly
                    onClick={(event) => selectCheckbox(event, issue.id)}
                    className="accent-primary ml-4 size-4 shrink-0 cursor-pointer"
                  />
                ) : null}
                <Link
                  href={`${issuesHref}/${issue.identifier}`}
                  className="focus-visible:outline-info block min-w-0 flex-1 px-4 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2"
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
                    titleClassName="text-fg truncate text-small font-medium"
                    metadata={mobileMetadata(
                      issue,
                      visible,
                      legacyProperties,
                      userLabels
                    )}
                    metadataClassName="text-fg-muted truncate text-caption"
                  />
                </Link>
                {actions ? (
                  <IssueActionsMenu
                    issue={issue}
                    issuesHref={issuesHref}
                    statuses={actions.statuses}
                    projects={actions.projects}
                    currentUserId={actions.currentUserId}
                    open={
                      openMenu?.scope === 'mobile' && openMenu.id === issue.id
                    }
                    onOpenChange={(open) =>
                      setOpenMenu(
                        open ? { id: issue.id, scope: 'mobile' } : null
                      )
                    }
                  />
                ) : null}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

function mobileMetadata(
  issue: Issue,
  visible: ReadonlySet<IssueDisplayProperty>,
  legacyProperties: boolean,
  userLabels: Readonly<Record<string, string>>
): string {
  if (legacyProperties)
    return `${issue.identifier} · ${issue.state?.name ?? formatIssueStatus(issue.status)} · ${formatIssuePriority(issue.priority)}`

  const parts: string[] = []
  if (visible.has('identifier')) parts.push(issue.identifier)
  if (visible.has('status'))
    parts.push(issue.state?.name ?? formatIssueStatus(issue.status))
  if (visible.has('priority')) parts.push(formatIssuePriority(issue.priority))
  if (visible.has('project')) parts.push(issue.projectKey || 'No project')
  if (visible.has('assignee') && issue.assigneeUserId)
    parts.push(userLabels[issue.assigneeUserId] ?? issue.assigneeUserId)
  if (visible.has('dueDate')) parts.push(`Due ${formatDate(issue.dueDate)}`)
  if (visible.has('estimate')) parts.push(`Estimate ${issue.estimate ?? '—'}`)
  if (visible.has('labels') && issue.labels?.length)
    parts.push(issue.labels.map((label) => label.name).join(', '))
  if (visible.has('parent')) parts.push(`Parent ${issue.parentIssueId ?? '—'}`)
  if (visible.has('subIssueProgress'))
    parts.push(`${issue.subIssueCount ?? 0} sub-issues`)
  if (visible.has('updated')) parts.push(formatDate(issue.updatedAt))
  return parts.join(' · ')
}
