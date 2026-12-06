'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'
import type { SortingState, ColumnVisibilityState } from '@tanstack/react-table'

import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { ModelName } from '@/ai/catalog/model-name'
import {
  AlignLeft,
  Calendar,
  CircleCheckIcon,
  ClipboardList,
  Clock,
  CreditCard,
  Folder,
  Hash,
  Sparkles,
  User,
} from '@/components/ui/icons'
import {
  DataTable,
  type DataTableColumnMeta,
  type DataTableGroup,
} from '@/design-system/data/data-table'
import { DataTableColumnHeader } from '@/design-system/data/data-table-column-header'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'
import { formatTimestampUtc, formatUsd } from './timeline/timeline-model'
import {
  computeRunsGridFooter,
  formatGridDateUtc,
  formatGridDuration,
  formatGridInteger,
  groupRunsGridRows,
  initialsForLabel,
  sortRunsGridRows,
  type RunsGridColumnKey,
  type RunsGridGroupBy,
  type RunsGridRow,
  type RunsGridSortKey,
} from './runs-grid-model'

export type RunsGridProps = {
  rows: readonly RunsGridRow[]
  hiddenColumns: ReadonlySet<RunsGridColumnKey>
  groupBy: RunsGridGroupBy
  sortKey: RunsGridSortKey
  onSortKeyChange: (next: RunsGridSortKey) => void
  onSelectSession?: (sessionId: string) => void
  emptyTitle?: string
  emptyDescription?: string
}

function sortingStateFromKey(sortKey: RunsGridSortKey): SortingState {
  switch (sortKey) {
    case 'started-asc':
      return [{ id: 'started', desc: false }]
    case 'duration-desc':
      return [{ id: 'duration', desc: true }]
    case 'duration-asc':
      return [{ id: 'duration', desc: false }]
    case 'cost-desc':
      return [{ id: 'cost', desc: true }]
    case 'tokens-desc':
      return [{ id: 'tokens', desc: true }]
    case 'title-asc':
      return [{ id: 'run', desc: false }]
    case 'status-asc':
      return [{ id: 'status', desc: false }]
    case 'started-desc':
    default:
      return [{ id: 'started', desc: true }]
  }
}

function sortKeyFromColumnClick(
  next: SortingState,
  fallback: RunsGridSortKey
): RunsGridSortKey {
  const first = next[0]
  if (!first) return 'started-desc'
  switch (first.id) {
    case 'started':
      return first.desc ? 'started-desc' : 'started-asc'
    case 'duration':
      return first.desc ? 'duration-desc' : 'duration-asc'
    case 'cost':
      return 'cost-desc'
    case 'tokens':
      return 'tokens-desc'
    case 'run':
      return 'title-asc'
    case 'status':
      return 'status-asc'
    default:
      return fallback
  }
}

/**
 * Dense spreadsheet grid for Runs (reference frame f05.png), configured on
 * Console's `DataTable` (`variant="grid"`) with numbered rows, sticky header,
 * column icons, status pills, agent/owner chips, loaded-page summary footer,
 * and automatic Console phone list fallback below `md`.
 */
export function RunsGrid({
  rows,
  hiddenColumns,
  groupBy,
  sortKey,
  onSortKeyChange,
  onSelectSession,
  emptyTitle = 'No runs in this view',
  emptyDescription = 'Agent runs appear here as soon as an orchestration session starts.',
}: RunsGridProps) {
  const router = useRouter()
  const sortedRows = React.useMemo(
    () => sortRunsGridRows(rows, sortKey),
    [rows, sortKey]
  )
  const groups = React.useMemo<DataTableGroup<RunsGridRow>[] | undefined>(() => {
    if (groupBy === 'none') return undefined
    return groupRunsGridRows(sortedRows, groupBy).map((group) => ({
      key: group.key,
      label: group.label,
      count: group.rows.length,
      rows: group.rows,
    }))
  }, [sortedRows, groupBy])

  const footer = React.useMemo(
    () => computeRunsGridFooter(sortedRows),
    [sortedRows]
  )

  const columnVisibility = React.useMemo<ColumnVisibilityState>(() => {
    const state: ColumnVisibilityState = {}
    for (const key of hiddenColumns) state[key] = false
    return state
  }, [hiddenColumns])

  const sorting = React.useMemo(() => sortingStateFromKey(sortKey), [sortKey])

  const handleSortingChange = React.useCallback(
    (updater: SortingState | ((old: SortingState) => SortingState)) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater
      onSortKeyChange(sortKeyFromColumnClick(next, sortKey))
    },
    [sorting, sortKey, onSortKeyChange]
  )

  const formattedSumCost =
    footer.sumCostAmount !== null
      ? formatUsd(footer.sumCostAmount, footer.costCurrency ?? 'USD')
      : null

  const columns = React.useMemo<ColumnDef<RunsGridRow, unknown>[]>(
    () => [
      {
        id: 'run',
        accessorKey: 'title',
        enableHiding: false,
        meta: {
          mobile: 'primary',
          cellClassName: 'max-w-[24rem]',
        } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Run"
            icon={<AlignLeft aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => {
          const item = row.original
          return (
            <div className="flex min-w-0 items-center gap-2">
              <Link
                href={item.href}
                onClick={(event) => event.stopPropagation()}
                className="text-fg min-w-0 truncate font-medium underline-offset-3 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)"
              >
                {item.title}
              </Link>
              {item.workerCount > 0 ? (
                <span className="bg-filled text-fg-muted rounded-pill shrink-0 px-1.5 py-0.5 text-[11px] leading-none tabular-nums">
                  +{item.workerCount}
                </span>
              ) : null}
            </div>
          )
        },
      },
      {
        id: 'agent',
        accessorKey: 'agentChipLabel',
        enableSorting: false,
        meta: { mobile: 'meta' } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Agent"
            icon={<Sparkles aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => {
          const item = row.original
          if (item.modelLabel) {
            return (
              <span
                data-slot="agent-chip"
                className="bg-filled text-fg rounded-pill inline-flex max-w-[16rem] items-center gap-1.5 px-2 py-0.5 text-xs font-medium"
              >
                <span className="text-fg-muted shrink-0 truncate">
                  {item.harnessLabel} ·
                </span>
                <ModelName
                  modelKey={item.modelKey}
                  rawModelIdentifier={item.rawModelIdentifier}
                  name={item.modelLabel}
                  iconKey={item.modelIconKey}
                  effort={item.reasoningEffort}
                  size={14}
                />
              </span>
            )
          }
          return (
            <span
              data-slot="agent-chip"
              className="bg-filled text-fg rounded-pill inline-flex max-w-[14rem] items-center gap-1.5 px-2 py-0.5 text-xs font-medium"
            >
              <AiBrandIcon
                iconKey={item.harnessIconKey}
                name={item.agentChipLabel}
                size={14}
              />
              <span className="truncate">{item.agentChipLabel}</span>
            </span>
          )
        },
      },
      {
        id: 'status',
        accessorKey: 'statusLabel',
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Status"
            icon={<CircleCheckIcon aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => (
          <Badge variant="pill" tone={row.original.statusTone}>
            {row.original.statusLabel}
          </Badge>
        ),
      },
      {
        id: 'issue',
        accessorKey: 'issueKey',
        enableSorting: false,
        meta: { mobile: 'hidden' } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Issue"
            icon={<Hash aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => {
          const item = row.original
          if (!item.issueKey || !item.issueHref) {
            return <span className="text-fg-muted">—</span>
          }
          return (
            <Link
              href={item.issueHref}
              onClick={(event) => event.stopPropagation()}
              className="text-fg-muted hover:text-fg text-caption font-mono underline-offset-3 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)"
            >
              {item.issueKey}
            </Link>
          )
        },
      },
      {
        id: 'project',
        accessorKey: 'projectLabel',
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
          <span className="text-fg-muted text-caption block max-w-[11rem] truncate">
            {row.original.projectLabel}
          </span>
        ),
      },
      {
        id: 'started',
        accessorKey: 'startedAtMs',
        meta: { mobile: 'meta' } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Started"
            icon={<Calendar aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => (
          <span
            className="text-fg-muted text-caption tabular-nums"
            title={formatTimestampUtc(row.original.startedAtUnix)}
          >
            {formatGridDateUtc(row.original.startedAtUnix)}
          </span>
        ),
      },
      {
        id: 'duration',
        accessorKey: 'durationSeconds',
        meta: {
          mobile: 'meta',
          align: 'right',
        } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Duration"
            icon={<Clock aria-hidden="true" />}
            align="right"
          />
        ),
        cell: ({ row }) => (
          <span className="text-fg text-caption tabular-nums">
            {formatGridDuration(row.original.durationSeconds)}
          </span>
        ),
        footer: () =>
          footer.averageDurationSeconds !== null ? (
            <span title="Average duration across runs on this loaded page">
              Page avg {formatGridDuration(footer.averageDurationSeconds)}
            </span>
          ) : null,
      },
      {
        id: 'cost',
        accessorKey: 'costAmount',
        meta: {
          mobile: 'hidden',
          align: 'right',
        } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Cost"
            icon={<CreditCard aria-hidden="true" />}
            align="right"
          />
        ),
        cell: ({ row }) => {
          const formatted = formatUsd(
            row.original.costAmount,
            row.original.costCurrency ?? 'USD'
          )
          return formatted ? (
            <span className="text-fg text-caption tabular-nums">
              {formatted}
            </span>
          ) : (
            <span className="text-fg-muted">—</span>
          )
        },
        footer: () =>
          footer.mixedCurrencies ? (
            <span title="Loaded page contains multiple currencies">
              Mixed currencies
            </span>
          ) : formattedSumCost ? (
            <span title="Estimated cost sum across priced runs on this loaded page">
              Page sum {formattedSumCost}
            </span>
          ) : null,
      },
      {
        id: 'tokens',
        accessorKey: 'totalTokens',
        meta: {
          mobile: 'hidden',
          align: 'right',
        } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Tokens"
            icon={<Hash aria-hidden="true" />}
            align="right"
          />
        ),
        cell: ({ row }) =>
          row.original.totalTokens !== null ? (
            <span className="text-fg text-caption tabular-nums">
              {formatGridInteger(row.original.totalTokens)}
            </span>
          ) : (
            <span className="text-fg-muted">—</span>
          ),
        footer: () =>
          footer.sumTokens !== null ? (
            <span title="Token sum across runs on this loaded page">
              Page sum {formatGridInteger(footer.sumTokens)}
            </span>
          ) : null,
      },
      {
        id: 'owner',
        accessorKey: 'ownerLabel',
        enableSorting: false,
        meta: { mobile: 'hidden' } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Owner"
            icon={<User aria-hidden="true" />}
          />
        ),
        cell: ({ row }) => {
          const owner = row.original.ownerLabel
          if (!owner) return <span className="text-fg-muted">—</span>
          return (
            <span
              data-slot="owner-chip"
              className="bg-filled text-fg rounded-pill inline-flex max-w-[10rem] items-center gap-1.5 py-0.5 pr-2 pl-1 text-xs"
            >
              <span
                aria-hidden="true"
                className="bg-panel border-line text-fg-muted inline-flex size-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-semibold"
              >
                {initialsForLabel(owner)}
              </span>
              <span className="truncate">{owner}</span>
            </span>
          )
        },
      },
      {
        id: 'tasks',
        accessorFn: (row) => row.tasksDone,
        enableSorting: false,
        meta: {
          mobile: 'hidden',
          align: 'right',
        } satisfies DataTableColumnMeta,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Tasks"
            icon={<ClipboardList aria-hidden="true" />}
            align="right"
          />
        ),
        cell: ({ row }) =>
          row.original.tasksTotal > 0 ? (
            <span className="text-fg-muted text-caption tabular-nums">
              {row.original.tasksDone}/{row.original.tasksTotal}
            </span>
          ) : (
            <span className="text-fg-muted">—</span>
          ),
        footer: () =>
          footer.hasTasks ? (
            <span title="Task progress sum across runs on this loaded page">
              Page sum {footer.tasksDoneSum}/{footer.tasksTotalSum}
            </span>
          ) : null,
      },
    ],
    [footer, formattedSumCost]
  )

  const recordSummary = `${footer.recordCount} ${footer.recordCount === 1 ? 'run' : 'runs'} (loaded page)`

  const phoneFooterMetrics = (
    <>
      {footer.averageDurationSeconds !== null ? (
        <span>
          Page avg {formatGridDuration(footer.averageDurationSeconds)}
        </span>
      ) : null}
      {formattedSumCost ? <span>Page sum {formattedSumCost}</span> : null}
      {footer.sumTokens !== null ? (
        <span>Page sum {formatGridInteger(footer.sumTokens)} tokens</span>
      ) : null}
    </>
  )

  return (
    <DataTable
      variant="grid"
      numberedRows
      stickyHeader
      showFooter={sortedRows.length > 0}
      footerSummary={recordSummary}
      phoneFooterMetrics={phoneFooterMetrics}
      caption="Runs grid"
      columns={columns}
      data={sortedRows}
      groups={groups}
      columnVisibility={columnVisibility}
      sorting={sorting}
      onSortingChange={handleSortingChange}
      manualSorting
      getRowId={(row) => row.id}
      onRowClick={(row) => {
        if (onSelectSession) {
          onSelectSession(row.id)
          return
        }
        router.push(row.href)
      }}
      emptyState={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{emptyTitle}</EmptyTitle>
            <EmptyDescription>{emptyDescription}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      }
    />
  )
}
