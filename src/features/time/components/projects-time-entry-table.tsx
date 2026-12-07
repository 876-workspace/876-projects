'use client'

import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ColumnVisibilityState } from '@tanstack/react-table'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'
import { formatMinutesToHMM } from '@/features/time/ui/duration'

import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import {
  DensityControl,
  useListDensity,
} from '@/components/patterns/density-control'
import type { ProjectsTimeRow } from './time-entry-rows.js'
import { Button } from '@/design-system/primitives/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'

const ALL_COLUMNS = [
  { key: 'date', label: 'Date' },
  { key: 'context', label: 'Context' },
  { key: 'time', label: 'Time' },
  { key: 'duration', label: 'Duration' },
  { key: 'worker', label: 'Worker' },
  { key: 'status', label: 'Status' },
] as const

type ColumnKey = (typeof ALL_COLUMNS)[number]['key']

function statusTone(status: ProjectsTimeRow['approvalStatus']): StatusTone {
  switch (status) {
    case 'approved':
      return 'positive'
    case 'rejected':
      return 'negative'
    case 'submitted':
      return 'info'
    default:
      return 'neutral'
  }
}

function formatClock(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export type ProjectsTimeEntryTableProps = {
  entries: readonly ProjectsTimeRow[]
  /** Row detail destinations are `${detailBaseHref}/${id}`. */
  detailBaseHref: string
  actions?: { edit?: boolean; clone?: boolean; remove?: boolean }
  onEdit?: (id: string) => void
  onClone?: (id: string) => void
  onDelete?: (id: string) => void
}

/**
 * Projects-native time-entry table. Replaces the shared TimeEntryTable on
 * Projects routes; the shared package keeps serving Books untouched.
 */
export function ProjectsTimeEntryTable({
  entries,
  detailBaseHref,
  actions = {},
  onEdit,
  onClone,
  onDelete,
}: ProjectsTimeEntryTableProps) {
  const router = useRouter()
  const [hidden, setHidden] = useState<ReadonlySet<ColumnKey>>(new Set())
  const [density, setDensity] = useListDensity('time-entries')

  function toggleColumn(key: ColumnKey, next: boolean) {
    setHidden((prev) => {
      const copy = new Set(prev)
      if (next) copy.delete(key)
      else copy.add(key)
      return copy
    })
  }

  const columnVisibility = useMemo<ColumnVisibilityState>(() => {
    const state: ColumnVisibilityState = {}
    for (const key of hidden) state[key] = false
    return state
  }, [hidden])

  const rowMenu = useCallback(
    (entry: ProjectsTimeRow) => {
      const canEdit = actions.edit !== false && !entry.locked
      const canRemove = actions.remove !== false && !entry.locked
      const canClone = actions.clone !== false
      if (
        (!canEdit || !onEdit) &&
        (!canClone || !onClone) &&
        (!canRemove || !onDelete)
      )
        return null
      return (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Actions for ${entry.contextLabel}`}
                onClick={(event) => event.stopPropagation()}
              >
                <span aria-hidden="true">···</span>
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            {canEdit && onEdit ? (
              <DropdownMenuItem onClick={() => onEdit(entry.id)}>
                Edit
              </DropdownMenuItem>
            ) : null}
            {canClone && onClone ? (
              <DropdownMenuItem onClick={() => onClone(entry.id)}>
                Clone
              </DropdownMenuItem>
            ) : null}
            {canRemove && onDelete ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => onDelete(entry.id)}
                  className="text-bad focus:text-bad"
                >
                  Delete
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      )
    },
    [actions.clone, actions.edit, actions.remove, onClone, onDelete, onEdit]
  )

  const columns = useMemo<ColumnDef<ProjectsTimeRow, unknown>[]>(
    () => [
      {
        id: 'date',
        accessorKey: 'workDate',
        enableSorting: false,
        meta: { mobile: 'meta' } satisfies DataTableColumnMeta,
        header: 'Date',
      },
      {
        id: 'context',
        accessorKey: 'contextLabel',
        enableSorting: false,
        meta: { mobile: 'primary' } satisfies DataTableColumnMeta,
        header: 'Context',
        cell: ({ row }) => {
          const entry = row.original
          return (
            <Link
              href={`${detailBaseHref}/${entry.id}`}
              onClick={(event) => event.stopPropagation()}
              className="focus-visible:outline-info text-fg rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {entry.contextLabel}
            </Link>
          )
        },
      },
      {
        id: 'time',
        enableSorting: false,
        meta: { mobile: 'hidden' } satisfies DataTableColumnMeta,
        header: 'Time',
        cell: ({ row }) => {
          const entry = row.original
          if (entry.startedAt !== null && entry.endedAt !== null) {
            return `${formatClock(entry.startedAt)}–${formatClock(entry.endedAt)}`
          }
          return entry.startedAt !== null ? 'Running' : '—'
        },
      },
      {
        id: 'duration',
        accessorFn: (entry) =>
          entry.durationMinutes !== null
            ? formatMinutesToHMM(entry.durationMinutes)
            : '',
        enableSorting: false,
        meta: { mobile: 'meta' } satisfies DataTableColumnMeta,
        header: 'Duration',
        cell: ({ row }) => {
          const entry = row.original
          const duration =
            entry.durationMinutes !== null
              ? formatMinutesToHMM(entry.durationMinutes)
              : '—'
          return <span className="tabular-nums">{duration}</span>
        },
      },
      {
        id: 'worker',
        accessorKey: 'workerLabel',
        enableSorting: false,
        meta: { mobile: 'hidden' } satisfies DataTableColumnMeta,
        header: 'Worker',
      },
      {
        id: 'status',
        accessorKey: 'approvalStatus',
        enableSorting: false,
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: 'Status',
        cell: ({ row }) => {
          const entry = row.original
          return (
            <span className="flex items-center gap-2">
              {entry.approvalStatus === 'approved' ? (
                <span className="text-fg-muted text-small capitalize">
                  {entry.approvalStatus}
                </span>
              ) : (
                <Badge tone={statusTone(entry.approvalStatus)}>
                  <span className="capitalize">{entry.approvalStatus}</span>
                </Badge>
              )}
              {entry.locked ? (
                <span className="text-fg-muted text-caption">Locked</span>
              ) : null}
            </span>
          )
        },
      },
      {
        id: 'actions',
        enableSorting: false,
        enableHiding: false,
        meta: {
          mobile: 'trailing',
          headerClassName: 'w-12',
          cellClassName: 'w-12 text-right',
        } satisfies DataTableColumnMeta,
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => rowMenu(row.original),
      },
    ],
    [detailBaseHref, rowMenu]
  )

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-end gap-2 px-4 pt-3">
        <DensityControl value={density} onChange={setDensity} />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button type="button" variant="secondary" size="sm">
                Columns
              </Button>
            }
          />
          <DropdownMenuContent align="end" aria-label="Column visibility">
            {ALL_COLUMNS.map((column) => (
              <DropdownMenuCheckboxItem
                key={column.key}
                checked={!hidden.has(column.key)}
                onCheckedChange={(next) => toggleColumn(column.key, next)}
              >
                {column.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <DataTable
        columns={columns}
        data={entries as ProjectsTimeRow[]}
        density={density}
        caption="Time entries"
        columnVisibility={columnVisibility}
        getRowId={(entry) => entry.id}
        onRowClick={(entry) => router.push(`${detailBaseHref}/${entry.id}`)}
        emptyState={
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No time entries</EmptyTitle>
            </EmptyHeader>
          </Empty>
        }
      />
    </div>
  )
}
