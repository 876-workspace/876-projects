'use client'

import { issueInCollectionHref } from './issue-collection-context'
import { personLabel } from '@/lib/people/display'
import Link from 'next/link'
import {
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import type { Issue, IssueDisplayProperty } from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'

import { ChevronRight } from '@/components/ui/icons'
import { isEditableTarget } from '@/components/patterns/command-menu'
import {
  DensityControl,
  useListDensity,
} from '@/components/patterns/density-control'
import { RecordTableRow } from '@/components/patterns/record-table-row'
import { WorkItemIcon } from '@/components/patterns/work-item-icon'
import { WorkItemRow } from '@/components/patterns/work-item-row'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import type { TableDensity } from '@/design-system/data/table-density'
import { Badge } from '@/design-system/primitives/badge'
import { resolveTone } from '@/design-system/primitives/tone'
import {
  IssueActionsMenu,
  type IssueActionsConfig,
} from '@/features/projects/components/issue-actions-menu'
import { formatDate } from '@/features/projects/format-date'
import { useOptimisticIssues } from '@/features/projects/issue-optimistic'
import { useIssueSelectionOptional } from '@/features/projects/issue-selection'
import { formatIssueStatus } from '@/features/projects/status-badges'
import {
  issuePriorityTone,
  issueStatusTone,
} from '@/features/projects/status-tones'

/**
 * Issues table built on Console's `Table`, `Badge`, `Empty` and phone list
 * rows (`.ds-mrow`): identifier, quiet title, one status pill per row,
 * constant-column folding, comfortable density by default, keyboard selection.
 */
export function IssuesTable({
  issues: serverIssues,
  issuesHref,
  collection,
  showProject = false,
  userLabels = {},
  projectLabels = {},
  emptyTitle = 'No issues yet',
  emptyDescription,
  emptyAction,
  selectable = false,
  actions,
  properties,
  density: fixedDensity = 'comfortable',
  densityKey,
  constantNote,
  simplifiedColumns = false,
}: {
  issues: readonly Issue[]
  issuesHref: string
  collection?: string
  userLabels?: Readonly<Record<string, string>>
  projectLabels?: Readonly<Record<string, string>>
  showProject?: boolean
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: React.ReactNode
  selectable?: boolean
  simplifiedColumns?: boolean
  actions?: IssueActionsConfig
  properties?: readonly IssueDisplayProperty[]
  density?: TableDensity
  /** When set, persists row density and renders the desktop density switch. */
  densityKey?: string
  /** Optional quiet note above the table (e.g. folded constant status). */
  constantNote?: string
}) {
  const issues = useOptimisticIssues(serverIssues)
  const [storedDensity, setStoredDensity, densityPending] = useListDensity(
    densityKey ?? 'issues',
    fixedDensity
  )
  const activeDensity = densityKey ? storedDensity : fixedDensity
  const legacyProperties = properties === undefined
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
  const uniqueStatusLabels = new Set(
    issues.map((issue) => issue.state?.name ?? formatIssueStatus(issue.status))
  )
  const foldedStatusLabel =
    legacyProperties &&
    visible.has('status') &&
    issues.length >= 2 &&
    uniqueStatusLabels.size === 1
      ? [...uniqueStatusLabels][0]
      : null
  if (foldedStatusLabel) visible.delete('status')
  const effectiveConstantNote =
    constantNote ??
    (foldedStatusLabel ? `Every issue is ${foldedStatusLabel}.` : undefined)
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

  const colCount =
    (activeSelection ? 1 : 0) +
    (visible.has('identifier') ? 1 : 0) +
    1 +
    (visible.has('status') ? 1 : 0) +
    (visible.has('priority') ? 1 : 0) +
    (visible.has('project') ? 1 : 0) +
    (visible.has('assignee') ? 1 : 0) +
    (visible.has('dueDate') ? 1 : 0) +
    (visible.has('estimate') ? 1 : 0) +
    (visible.has('labels') ? 1 : 0) +
    (visible.has('parent') ? 1 : 0) +
    (visible.has('subIssueProgress') ? 1 : 0) +
    (visible.has('updated') ? 1 : 0) +
    (actions ? 1 : 0)

  return (
    <div data-slot="issues-table" onKeyDown={handleKeyDown}>
      {effectiveConstantNote || (densityKey && issues.length > 0) ? (
        <div className="border-divider hidden items-center justify-between gap-3 border-b px-4 py-2 md:flex">
          <p className="text-fg-muted text-caption">
            {effectiveConstantNote ?? ''}
          </p>
          {densityKey && issues.length > 0 ? (
            <DensityControl
              value={activeDensity}
              disabled={densityPending}
              onChange={setStoredDensity}
            />
          ) : null}
        </div>
      ) : null}

      <div className="hidden min-w-0 md:block">
        <Table density={activeDensity}>
          <TableCaption className="sr-only">Issues</TableCaption>
          <TableHeader>
            <TableRow>
              {activeSelection ? (
                <TableHead className="w-10 pr-0">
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
                    className="accent-accent-solid size-4 cursor-pointer align-middle"
                  />
                </TableHead>
              ) : null}
              {visible.has('identifier') ? (
                <TableHead
                  aria-label="ID"
                  className={simplifiedColumns ? 'w-px' : undefined}
                >
                  {simplifiedColumns ? '' : 'ID'}
                </TableHead>
              ) : null}
              <TableHead>Title</TableHead>
              {!simplifiedColumns && visible.has('status') ? (
                <TableHead>Status</TableHead>
              ) : null}
              {visible.has('priority') ? <TableHead>Priority</TableHead> : null}
              {visible.has('project') ? <TableHead>Project</TableHead> : null}
              {visible.has('assignee') ? <TableHead>Assignee</TableHead> : null}
              {visible.has('dueDate') ? <TableHead>Due</TableHead> : null}
              {visible.has('estimate') ? <TableHead>Estimate</TableHead> : null}
              {visible.has('labels') ? <TableHead>Labels</TableHead> : null}
              {visible.has('parent') ? <TableHead>Parent</TableHead> : null}
              {visible.has('subIssueProgress') ? (
                <TableHead>Sub-issues</TableHead>
              ) : null}
              {visible.has('updated') ? <TableHead>Updated</TableHead> : null}
              {simplifiedColumns && visible.has('status') ? (
                <TableHead>Status</TableHead>
              ) : null}
              {actions ? (
                <TableHead aria-label="Actions" className="text-right" />
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {issues.length === 0 ? (
              <TableRow>
                <TableCell colSpan={colCount} className="py-8">
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>{emptyTitle}</EmptyTitle>
                      {emptyDescription ? (
                        <EmptyDescription>{emptyDescription}</EmptyDescription>
                      ) : null}
                    </EmptyHeader>
                    {emptyAction ? (
                      <EmptyContent>{emptyAction}</EmptyContent>
                    ) : null}
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              issues.map((issue) => {
                const selected = activeSelection?.selectedIds.has(issue.id)
                const statusTone = issueStatusTone(
                  issue.state?.category ?? issue.status
                )
                return (
                  <RecordTableRow
                    key={issue.id}
                    href={issueInCollectionHref(issuesHref, issue.identifier, collection)}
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
                      <TableCell className="w-10 pr-0">
                        <input
                          type="checkbox"
                          aria-label={`Select ${issue.identifier}`}
                          checked={Boolean(selected)}
                          readOnly
                          onClick={(event) => selectCheckbox(event, issue.id)}
                          className="accent-accent-solid size-4 cursor-pointer"
                        />
                      </TableCell>
                    ) : null}
                    {visible.has('identifier') ? (
                      <TableCell
                        className="text-caption w-px font-mono whitespace-nowrap tabular-nums"
                        style={
                          simplifiedColumns
                            ? { width: '1%', paddingRight: 4 }
                            : undefined
                        }
                      >
                        <Link
                          href={issueInCollectionHref(issuesHref, issue.identifier, collection)}
                          className="text-fg-muted hover:text-fg rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)"
                        >
                          {issue.identifier}
                        </Link>
                      </TableCell>
                    ) : null}
                    <TableCell>
                      <WorkItemRow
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
                            href={issueInCollectionHref(issuesHref, issue.identifier, collection)}
                            className="text-fg text-body block max-w-[60ch] min-w-0 truncate rounded-sm font-normal outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)"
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
                    </TableCell>
                    {!simplifiedColumns && visible.has('status') ? (
                      <TableCell>
                        <Badge
                          tone={statusTone}
                          className={
                            resolveTone(statusTone) === 'green'
                              ? 'max-md:hidden'
                              : undefined
                          }
                        >
                          {issue.state?.name ?? formatIssueStatus(issue.status)}
                        </Badge>
                      </TableCell>
                    ) : null}
                    {visible.has('priority') ? (
                      <TableCell>
                        {issue.priority === 'urgent' ||
                        issue.priority === 'high' ? (
                          <Badge
                            variant="dot"
                            tone={issuePriorityTone(issue.priority)}
                          >
                            {formatIssuePriority(issue.priority)}
                          </Badge>
                        ) : (
                          <span className="text-fg-muted text-small">
                            {issue.priority === 'none'
                              ? '—'
                              : formatIssuePriority(issue.priority)}
                          </span>
                        )}
                      </TableCell>
                    ) : null}
                    {visible.has('project') ? (
                      <TableCell className="text-fg-muted text-caption font-mono">
                        {simplifiedColumns
                          ? issue.projectId
                            ? (projectLabels[issue.projectId] ??
                              'Project unavailable')
                            : 'No project'
                          : issue.projectKey || 'No project'}
                      </TableCell>
                    ) : null}
                    {visible.has('assignee') ? (
                      <TableCell className="text-fg-muted text-xs">
                        {issue.assigneeUserId ? (
                          <span className="font-mono">
                            {personLabel(userLabels, issue.assigneeUserId, 'Unassigned')}
                          </span>
                        ) : (
                          <span className="text-fg-muted">—</span>
                        )}
                      </TableCell>
                    ) : null}
                    {visible.has('dueDate') ? (
                      <TableCell className="text-fg-muted text-right text-xs tabular-nums">
                        {formatDate(issue.dueDate)}
                      </TableCell>
                    ) : null}
                    {visible.has('estimate') ? (
                      <TableCell className="text-fg-muted text-right text-xs tabular-nums">
                        {issue.estimate ?? '—'}
                      </TableCell>
                    ) : null}
                    {visible.has('labels') ? (
                      <TableCell className="text-fg-muted text-xs">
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
                          <span className="text-fg-muted">—</span>
                        )}
                      </TableCell>
                    ) : null}
                    {visible.has('parent') ? (
                      <TableCell className="text-fg-muted text-caption font-mono">
                        {issue.parentIssueId ? 'Parent issue' : '—'}
                      </TableCell>
                    ) : null}
                    {visible.has('subIssueProgress') ? (
                      <TableCell className="text-fg-muted text-right text-xs tabular-nums">
                        {issue.subIssueCount ?? 0}
                      </TableCell>
                    ) : null}
                    {visible.has('updated') ? (
                      <TableCell className="text-fg-muted text-right text-xs tabular-nums">
                        {formatDate(issue.updatedAt)}
                      </TableCell>
                    ) : null}
                    {simplifiedColumns && visible.has('status') ? (
                      <TableCell>
                        <Badge
                          tone={statusTone}
                          className={
                            resolveTone(statusTone) === 'green'
                              ? 'max-md:hidden'
                              : undefined
                          }
                        >
                          {issue.state?.name ?? formatIssueStatus(issue.status)}
                        </Badge>
                      </TableCell>
                    ) : null}
                    {actions ? (
                      <TableCell className="text-right">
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
                      </TableCell>
                    ) : null}
                  </RecordTableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Phone: headerless compact list rows following Console README. */}
      <div className="md:hidden">
        {activeSelection && issues.length > 0 ? (
          <div className="flex justify-end px-4 pb-1">
            <button
              type="button"
              aria-expanded={mobileSelecting}
              onClick={() => setMobileSelecting((current) => !current)}
              className="text-fg-muted hover:text-fg text-caption rounded-sm py-1 font-medium outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
            >
              {mobileSelecting ? 'Done' : 'Select'}
            </button>
          </div>
        ) : null}
        {issues.length === 0 ? (
          <div className="px-4 py-10">
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{emptyTitle}</EmptyTitle>
                {emptyDescription ? (
                  <EmptyDescription>{emptyDescription}</EmptyDescription>
                ) : null}
              </EmptyHeader>
              {emptyAction ? <EmptyContent>{emptyAction}</EmptyContent> : null}
            </Empty>
          </div>
        ) : (
          <ul className="m-0 list-none p-0">
            {issues.map((issue) => {
              const selected = activeSelection?.selectedIds.has(issue.id)
              return (
                <li
                  key={issue.id}
                  data-state={selected ? 'selected' : undefined}
                  onContextMenu={
                    actions
                      ? (event) => {
                          event.preventDefault()
                          setOpenMenu({ id: issue.id, scope: 'mobile' })
                        }
                      : undefined
                  }
                  className="border-divider flex items-center gap-1 border-b pr-2 last:border-b-0"
                >
                  {activeSelection && mobileSelecting ? (
                    <input
                      type="checkbox"
                      aria-label={`Select ${issue.identifier}`}
                      checked={Boolean(selected)}
                      readOnly
                      onClick={(event) => selectCheckbox(event, issue.id)}
                      className="accent-accent-solid ml-4 size-4 shrink-0 cursor-pointer"
                    />
                  ) : null}
                  <Link
                    href={`${issuesHref}/${issue.identifier}`}
                    className="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) focus-visible:ring-inset"
                  >
                    <WorkItemRow
                      icon={
                        <WorkItemIcon
                          typeKey={issue.typeKey}
                          typeName={issue.type?.name}
                          workKind={issue.workKind}
                          className="mr-0"
                        />
                      }
                      title={issue.title}
                      titleClassName="text-fg truncate text-[0.9375rem] font-medium"
                      metadata={mobileMetadata(
                        issue,
                        visible,
                        legacyProperties,
                        userLabels
                      )}
                      metadataClassName="text-fg-muted truncate text-caption"
                    />
                    {!actions ? (
                      <ChevronRight
                        aria-hidden="true"
                        className="text-fg-faint size-4 shrink-0"
                      />
                    ) : null}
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
                </li>
              )
            })}
          </ul>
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
    return `${issue.identifier} · ${issue.state?.name ?? formatIssueStatus(issue.status)} · ${issue.priority === 'none' ? '—' : formatIssuePriority(issue.priority)}`

  const parts: string[] = []
  if (visible.has('identifier')) parts.push(issue.identifier)
  if (visible.has('status'))
    parts.push(issue.state?.name ?? formatIssueStatus(issue.status))
  if (visible.has('priority'))
    parts.push(
      issue.priority === 'none' ? '—' : formatIssuePriority(issue.priority)
    )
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
