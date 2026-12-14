'use client'

import { personLabel } from '@/lib/people/display'
import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'
import type {
  RowSelectionState,
  SortingState,
  ColumnVisibilityState,
} from '@tanstack/react-table'
import {
  DEFAULT_ISSUE_DISPLAY_PROPERTIES,
  ISSUE_DISPLAY_PROPERTIES,
  type Issue,
  type IssueDisplayProperty,
  type IssueOrder,
} from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'

import {
  AlignLeft,
  CalculatorIcon,
  Calendar,
  CircleCheckIcon,
  ClipboardList,
  Clock,
  Flag,
  Folder,
  Hash,
  Link2,
  TagIcon,
  User,
} from '@/components/ui/icons'
import { isEditableTarget } from '@/components/patterns/command-menu'
import { WorkItemIcon } from '@/components/patterns/work-item-icon'
import {
  DataTable,
  type DataTableColumnMeta,
  type DataTableGroup,
} from '@/design-system/data/data-table'
import { DataTableColumnHeader } from '@/design-system/data/data-table-column-header'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'
import { formatDate } from '@/features/projects/format-date'
import { createIssueGroups } from '@/features/projects/issue-grouping'
import { useOptimisticIssues } from '@/features/projects/issue-optimistic'
import { useIssueSelectionOptional } from '@/features/projects/issue-selection'
import { formatIssueStatus } from '@/features/projects/status-badges'
import {
  issuePriorityTone,
  issueStatusTone,
} from '@/features/projects/status-tones'
import type { IssueGroupBy } from '@/types/issues'

import {
  IssueActionsMenu,
  type IssueActionsConfig,
} from './issue-actions-menu'
import {
  computeIssuesGridFooter,
  formatEstimateNumber,
  initialsForAssignee,
  issuesSortKeyFromOrder,
  sortIssuesGridRows,
  type IssuesGridSortKey,
} from './issues-grid-model'

export type IssuesGridProps = {
  issues: readonly Issue[]
  issuesHref: string
  userLabels?: Readonly<Record<string, string>>
  properties?: readonly IssueDisplayProperty[]
  groupBy?: IssueGroupBy
  showEmptyGroups?: boolean
  defaultOrder?: IssueOrder
  sortKey?: IssuesGridSortKey
  onSortKeyChange?: (next: IssuesGridSortKey) => void
  selectable?: boolean
  actions?: IssueActionsConfig
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: React.ReactNode
}

function sortingStateFromKey(sortKey: IssuesGridSortKey): SortingState {
  switch (sortKey) {
    case 'identifier-asc':
      return [{ id: 'identifier', desc: false }]
    case 'title-asc':
      return [{ id: 'title', desc: false }]
    case 'priority-desc':
      return [{ id: 'priority', desc: true }]
    case 'due-asc':
      return [{ id: 'dueDate', desc: false }]
    case 'estimate-desc':
      return [{ id: 'estimate', desc: true }]
    case 'updated-desc':
      return [{ id: 'updated', desc: true }]
    case 'created-desc':
    case 'manual':
    default:
      return []
  }
}

function sortKeyFromColumnClick(
  next: SortingState,
  fallback: IssuesGridSortKey
): IssuesGridSortKey {
  const first = next[0]
  if (!first) return 'updated-desc'
  switch (first.id) {
    case 'identifier':
      return 'identifier-asc'
    case 'title':
      return 'title-asc'
    case 'priority':
      return 'priority-desc'
    case 'dueDate':
      return 'due-asc'
    case 'estimate':
      return 'estimate-desc'
    case 'updated':
      return 'updated-desc'
    default:
      return fallback
  }
}

/**
 * Dense spreadsheet grid for Issues (reference frame f05.png), built on
 * Console's `DataTable` (`variant="grid"`) with numbered rows, sticky header,
 * column icons, status pills, assignee chips, inline grouping, loaded-page
 * summary footer, bulk selection, and Console phone list fallback below `md`.
 */
export function IssuesGrid({
  issues: serverIssues,
  issuesHref,
  userLabels = {},
  properties = DEFAULT_ISSUE_DISPLAY_PROPERTIES,
  groupBy = 'none',
  showEmptyGroups = false,
  defaultOrder = 'updated',
  sortKey: controlledSortKey,
  onSortKeyChange,
  selectable = false,
  actions,
  emptyTitle = 'No issues yet',
  emptyDescription,
  emptyAction,
}: IssuesGridProps) {
  const router = useRouter()
  const issues = useOptimisticIssues(serverIssues)
  const selection = useIssueSelectionOptional()
  const activeSelection = selectable ? selection : null
  const [openMenuId, setOpenMenuId] = React.useState<string | null>(null)
  const [localSort, setLocalSort] = React.useState<{
    order: IssueOrder
    key: IssuesGridSortKey
  } | null>(null)

  const effectiveSortKey =
    controlledSortKey ??
    (localSort?.order === defaultOrder
      ? localSort.key
      : issuesSortKeyFromOrder(defaultOrder))
  const setSortKey = React.useCallback(
    (next: IssuesGridSortKey) => {
      if (onSortKeyChange) onSortKeyChange(next)
      else setLocalSort({ order: defaultOrder, key: next })
    },
    [onSortKeyChange, defaultOrder]
  )

  // Only re-sort client-side when a non-server-native sort key is active, or
  // when controlled sortKey is used (e.g. project issues without `?order=`).
  const sortedIssues = React.useMemo(() => {
    if (
      controlledSortKey === undefined &&
      effectiveSortKey === issuesSortKeyFromOrder(defaultOrder)
    ) {
      return [...issues]
    }
    return sortIssuesGridRows(issues, effectiveSortKey)
  }, [issues, controlledSortKey, effectiveSortKey, defaultOrder])

  const groups = React.useMemo<DataTableGroup<Issue>[] | undefined>(() => {
    if (groupBy === 'none') return undefined
    const built = createIssueGroups(sortedIssues, groupBy, userLabels).filter(
      (group) => showEmptyGroups || group.issues.length > 0
    )
    return built.map((group) => ({
      key: group.key,
      label: group.label,
      count: group.issues.length,
      rows: group.issues,
    }))
  }, [sortedIssues, groupBy, userLabels, showEmptyGroups])

  const footer = React.useMemo(
    () => computeIssuesGridFooter(sortedIssues),
    [sortedIssues]
  )

  const columnVisibility = React.useMemo<ColumnVisibilityState>(() => {
    const visibleSet = new Set<IssueDisplayProperty>(properties)
    const state: ColumnVisibilityState = {}
    for (const prop of ISSUE_DISPLAY_PROPERTIES) {
      if (!visibleSet.has(prop)) state[prop] = false
    }
    return state
  }, [properties])

  const sorting = React.useMemo(
    () => sortingStateFromKey(effectiveSortKey),
    [effectiveSortKey]
  )

  const handleSortingChange = React.useCallback(
    (updater: SortingState | ((old: SortingState) => SortingState)) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater
      setSortKey(sortKeyFromColumnClick(next, effectiveSortKey))
    },
    [sorting, effectiveSortKey, setSortKey]
  )

  const orderedIds = React.useMemo(
    () => sortedIssues.map((issue) => issue.id),
    [sortedIssues]
  )

  const rowSelection = React.useMemo<RowSelectionState>(() => {
    if (!activeSelection) return {}
    const state: RowSelectionState = {}
    for (const id of orderedIds) {
      if (activeSelection.selectedIds.has(id)) state[id] = true
    }
    return state
  }, [activeSelection, orderedIds])

  const handleRowSelectionStateChange = React.useCallback(
    (
      updater:
        | RowSelectionState
        | ((old: RowSelectionState) => RowSelectionState)
    ) => {
      if (!activeSelection) return
      const next =
        typeof updater === 'function' ? updater(rowSelection) : updater
      const nextSelected = orderedIds.filter((id) => Boolean(next[id]))
      if (nextSelected.length === 0) {
        activeSelection.clear()
        return
      }
      if (nextSelected.length === orderedIds.length) {
        activeSelection.selectAll(orderedIds)
        return
      }
      const nextSet = new Set(nextSelected)
      for (const id of orderedIds) {
        const was = activeSelection.selectedIds.has(id)
        const now = nextSet.has(id)
        if (was !== now) activeSelection.toggle(id)
      }
    },
    [activeSelection, orderedIds, rowSelection]
  )

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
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
      if (!row || !id) return
      event.preventDefault()
      activeSelection.toggle(id)
      return
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
      const table = event.currentTarget.querySelector('table')
      if (!table?.contains(target)) return
      event.preventDefault()
      activeSelection.selectAll(orderedIds)
    }
  }

  const columns = React.useMemo<ColumnDef<Issue, unknown>[]>(() => {
    const base: ColumnDef<Issue, unknown>[] = [
      {
        id: 'identifier',
        accessorKey: 'identifier',
        meta: {
          mobile: 'meta',
          cellClassName: 'font-mono text-caption',
        } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="ID"
            icon={<Hash aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => {
          const issue = row.original
          return (
            <Link
              href={`${issuesHref}/${issue.identifier}`}
              onClick={(event) => event.stopPropagation()}
              className="text-fg-muted hover:text-fg rounded-sm font-mono tabular-nums outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)"
            >
              {issue.identifier}
            </Link>
          )
        },
      },
      {
        id: 'title',
        accessorKey: 'title',
        enableHiding: false,
        meta: {
          mobile: 'primary',
          cellClassName: 'max-w-[26rem]',
        } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Title"
            icon={<AlignLeft aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => {
          const issue = row.original
          return (
            <div className="flex min-w-0 items-center gap-2">
              <WorkItemIcon
                typeKey={issue.typeKey}
                typeName={issue.type?.name}
                workKind={issue.workKind}
                className="mr-0 shrink-0"
              />
              <Link
                href={`${issuesHref}/${issue.identifier}`}
                onClick={(event) => event.stopPropagation()}
                className="text-fg min-w-0 truncate font-medium underline-offset-3 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)"
              >
                {issue.title}
              </Link>
            </div>
          )
        },
      },
      {
        id: 'status',
        accessorFn: (row) => row.state?.name ?? formatIssueStatus(row.status),
        enableSorting: false,
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Status"
            icon={<CircleCheckIcon aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => {
          const issue = row.original
          const tone = issueStatusTone(issue.state?.category ?? issue.status)
          return (
            <Badge variant="pill" tone={tone}>
              {issue.state?.name ?? formatIssueStatus(issue.status)}
            </Badge>
          )
        },
      },
      {
        id: 'priority',
        accessorKey: 'priority',
        meta: { mobile: 'meta' } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Priority"
            icon={<Flag aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => {
          const issue = row.original
          if (issue.priority === 'urgent' || issue.priority === 'high') {
            return (
              <Badge variant="dot" tone={issuePriorityTone(issue.priority)}>
                {formatIssuePriority(issue.priority)}
              </Badge>
            )
          }
          return (
            <span className="text-fg-muted text-caption">
              {formatIssuePriority(issue.priority)}
            </span>
          )
        },
      },
      {
        id: 'assignee',
        accessorFn: (row) =>
          row.assigneeUserId
            ? personLabel(userLabels, row.assigneeUserId, '')
            : '',
        enableSorting: false,
        meta: { mobile: 'meta' } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Assignee"
            icon={<User aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => {
          const assigneeId = row.original.assigneeUserId
          if (!assigneeId) return <span className="text-fg-muted">—</span>
          const label = personLabel(userLabels, assigneeId, 'Unknown member')
          return (
            <span
              data-slot="assignee-chip"
              className="bg-filled text-fg rounded-pill inline-flex max-w-[11rem] items-center gap-1.5 py-0.5 pr-2 pl-1 text-xs"
            >
              <span
                aria-hidden="true"
                className="bg-panel border-line text-fg-muted inline-flex size-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-semibold"
              >
                {initialsForAssignee(label)}
              </span>
              <span className="truncate">{label}</span>
            </span>
          )
        },
      },
      {
        id: 'project',
        accessorKey: 'projectKey',
        enableSorting: false,
        meta: { mobile: 'hidden' } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Project"
            icon={<Folder aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => (
          <span className="text-fg-muted text-caption font-mono">
            {row.original.projectKey || 'No project'}
          </span>
        ),
      },
      {
        id: 'dueDate',
        accessorKey: 'dueDate',
        meta: {
          mobile: 'hidden',
          align: 'right',
        } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Due"
            icon={<Calendar aria-hidden="true" />}
            align="right"
          />
        ),
        cell: ({ row }) => (
          <span className="text-fg-muted text-caption tabular-nums">
            {formatDate(row.original.dueDate)}
          </span>
        ),
      },
      {
        id: 'estimate',
        accessorKey: 'estimate',
        meta: {
          mobile: 'hidden',
          align: 'right',
        } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Estimate"
            icon={<CalculatorIcon aria-hidden="true" />}
            align="right"
          />
        ),
        cell: ({ row }) =>
          row.original.estimate !== null ? (
            <span className="text-fg text-caption tabular-nums">
              {formatEstimateNumber(row.original.estimate)}
            </span>
          ) : (
            <span className="text-fg-muted">—</span>
          ),
        footer: () =>
          footer.estimateSum !== null ? (
            <span
              title={`Loaded-page estimate sum across ${footer.estimatedCount} estimated ${footer.estimatedCount === 1 ? 'issue' : 'issues'} (page avg ${formatEstimateNumber(footer.estimateAverage)})`}
            >
              Page sum {formatEstimateNumber(footer.estimateSum)}
            </span>
          ) : null,
      },
      {
        id: 'labels',
        accessorFn: (row) => row.labels.map((label) => label.name).join(', '),
        enableSorting: false,
        meta: { mobile: 'hidden' } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Labels"
            icon={<TagIcon aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => {
          const labels = row.original.labels
          if (!labels.length) return <span className="text-fg-muted">—</span>
          return (
            <span className="flex items-center gap-1.5">
              {labels.map((label) => (
                <span
                  key={label.id}
                  className="bg-filled text-fg-muted rounded-pill inline-flex items-center gap-1 px-2 py-0.5 text-xs"
                >
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full"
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
          )
        },
      },
      {
        id: 'parent',
        accessorKey: 'parentIssueId',
        enableSorting: false,
        meta: { mobile: 'hidden' } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Parent"
            icon={<Link2 aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => (
          <span className="text-fg-muted text-caption font-mono">
            {row.original.parentIssueId ?? '—'}
          </span>
        ),
      },
      {
        id: 'subIssueProgress',
        accessorKey: 'subIssueCount',
        enableSorting: false,
        meta: {
          mobile: 'hidden',
          align: 'right',
        } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Sub-issues"
            icon={<ClipboardList aria-hidden="true" />}
            align="right"
          />
        ),
        cell: ({ row }) => (
          <span className="text-fg-muted text-caption tabular-nums">
            {row.original.subIssueCount ?? 0}
          </span>
        ),
        footer: () =>
          footer.hasSubIssues ? (
            <span title="Sub-issue count sum across issues on this loaded page">
              Page sum {footer.subIssuesSum.toLocaleString('en-US')}
            </span>
          ) : null,
      },
      {
        id: 'updated',
        accessorKey: 'updatedAt',
        meta: {
          mobile: 'meta',
          align: 'right',
        } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Updated"
            icon={<Clock aria-hidden="true" />}
            align="right"
          />
        ),
        cell: ({ row }) => (
          <span className="text-fg-muted text-caption tabular-nums">
            {formatDate(row.original.updatedAt)}
          </span>
        ),
      },
    ]

    if (actions) {
      base.push({
        id: 'actions',
        enableSorting: false,
        enableHiding: false,
        size: 44,
        meta: {
          mobile: 'trailing',
          align: 'right',
          headerClassName: 'w-11 px-1.5',
          cellClassName: 'w-11 px-1.5 text-right',
        } satisfies DataTableColumnMeta,
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => {
          const issue = row.original
          return (
            <div
              className="inline-flex justify-end"
              onClick={(event) => event.stopPropagation()}
            >
              <IssueActionsMenu
                issue={issue}
                issuesHref={issuesHref}
                statuses={actions.statuses}
                projects={actions.projects}
                currentUserId={actions.currentUserId}
                open={openMenuId === issue.id}
                onOpenChange={(open) => setOpenMenuId(open ? issue.id : null)}
              />
            </div>
          )
        },
      })
    }

    return base
  }, [issuesHref, userLabels, footer, actions, openMenuId])

  const recordSummary = `${footer.recordCount} ${footer.recordCount === 1 ? 'issue' : 'issues'} (loaded page)`

  const phoneFooterMetrics =
    footer.estimateSum !== null || footer.hasSubIssues ? (
      <>
        {footer.estimateSum !== null ? (
          <span>
            Page sum {formatEstimateNumber(footer.estimateSum)} est (avg{' '}
            {formatEstimateNumber(footer.estimateAverage)})
          </span>
        ) : null}
        {footer.hasSubIssues ? (
          <span>
            Page sum {footer.subIssuesSum.toLocaleString('en-US')} sub-issues
          </span>
        ) : null}
      </>
    ) : null

  return (
    <div data-slot="issues-grid" onKeyDown={handleKeyDown}>
      <DataTable
        variant="grid"
        numberedRows
        stickyHeader
        showFooter={sortedIssues.length > 0}
        footerSummary={recordSummary}
        phoneFooterMetrics={phoneFooterMetrics}
        caption="Issues grid"
        columns={columns}
        data={sortedIssues}
        groups={groups}
        columnVisibility={columnVisibility}
        sorting={sorting}
        onSortingChange={handleSortingChange}
        manualSorting
        enableRowSelection={Boolean(activeSelection && sortedIssues.length > 0)}
        rowSelection={rowSelection}
        onRowSelectionStateChange={handleRowSelectionStateChange}
        getRowId={(issue) => issue.id}
        onRowClick={(issue) => router.push(`${issuesHref}/${issue.identifier}`)}
        onRowContextMenu={
          actions
            ? (issue, event) => {
                event.preventDefault()
                setOpenMenuId(issue.id)
              }
            : undefined
        }
        onRowFocus={
          activeSelection
            ? (issue) => activeSelection.highlight(issue.id)
            : undefined
        }
        getRowProps={(issue) => ({
          'data-issue-id': issue.id,
          tabIndex: activeSelection ? 0 : undefined,
        })}
        emptyState={
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{emptyTitle}</EmptyTitle>
              {emptyDescription ? (
                <EmptyDescription>{emptyDescription}</EmptyDescription>
              ) : null}
            </EmptyHeader>
            {emptyAction ? <EmptyContent>{emptyAction}</EmptyContent> : null}
          </Empty>
        }
      />
    </div>
  )
}
