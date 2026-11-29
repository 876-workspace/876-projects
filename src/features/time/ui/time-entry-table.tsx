'use client'

import { useMemo, useState } from 'react'

import { cn } from '../../../lib/utils.js'
import { Badge } from '@/components/ui/components/badge'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/components/dropdown-menu'
import { Button } from '@/components/ui/components/button'
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/components/empty'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/components/table'

import { formatMinutesToHMM } from './duration.js'
import type {
  ExtraColumn,
  TimeEntryRow,
  TimeEntryRowActions,
} from './shared.js'

export type TimeEntryGroupBy = 'date' | 'context' | 'worker'

export type TimeEntryTableProps = {
  entries: readonly TimeEntryRow[]
  /** Row detail destinations are `${detailBaseHref}/${id}`. */
  detailBaseHref: string
  actions?: TimeEntryRowActions
  groupBy?: TimeEntryGroupBy | null
  extraColumns?: readonly ExtraColumn[]
  onEdit?: (id: string) => void
  onClone?: (id: string) => void
  onHistory?: (id: string) => void
  onDelete?: (id: string) => void
  className?: string
}

const ALL_COLUMNS = [
  { key: 'date', label: 'Date' },
  { key: 'context', label: 'Context' },
  { key: 'time', label: 'Time' },
  { key: 'duration', label: 'Duration' },
  { key: 'worker', label: 'Worker' },
  { key: 'status', label: 'Status' },
] as const

type ColumnKey = (typeof ALL_COLUMNS)[number]['key']

function statusVariant(status: TimeEntryRow['approvalStatus']) {
  switch (status) {
    case 'submitted':
      return 'info' as const
    case 'approved':
      return 'success' as const
    case 'rejected':
      return 'destructive' as const
    default:
      return 'secondary' as const
  }
}

function formatClock(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function groupKey(entry: TimeEntryRow, groupBy: TimeEntryGroupBy): string {
  switch (groupBy) {
    case 'context':
      return entry.contextLabel
    case 'worker':
      return entry.workerLabel
    default:
      return entry.workDate
  }
}

/**
 * Dense time-entry table. Badges are reserved for approval status; the locked
 * state renders as plain text. Host-only billing columns slot in through
 * `extraColumns`. The column-visibility menu stays available with zero rows.
 */
export function TimeEntryTable({
  entries,
  detailBaseHref,
  actions = {},
  groupBy = null,
  extraColumns = [],
  onEdit,
  onClone,
  onHistory,
  onDelete,
  className,
}: TimeEntryTableProps) {
  const [hidden, setHidden] = useState<ReadonlySet<ColumnKey>>(new Set())
  const visible = useMemo(
    () => ALL_COLUMNS.filter((column) => !hidden.has(column.key)),
    [hidden]
  )

  const groups = useMemo(() => {
    if (!groupBy) return null
    const map = new Map<string, TimeEntryRow[]>()
    for (const entry of entries) {
      const key = groupKey(entry, groupBy)
      const list = map.get(key)
      if (list) list.push(entry)
      else map.set(key, [entry])
    }
    return [...map.entries()]
  }, [entries, groupBy])

  function toggleColumn(key: ColumnKey, next: boolean) {
    setHidden((prev) => {
      const copy = new Set(prev)
      if (next) copy.delete(key)
      else copy.add(key)
      return copy
    })
  }

  function rowMenu(entry: TimeEntryRow) {
    const canEdit = actions.edit !== false && !entry.locked
    const canRemove = actions.remove !== false && !entry.locked
    const canClone = actions.clone !== false
    const canHistory = actions.history !== false
    if (
      (!canEdit || !onEdit) &&
      (!canClone || !onClone) &&
      (!canHistory || !onHistory) &&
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
              size="icon-sm"
              aria-label={`Actions for ${entry.contextLabel}`}
            />
          }
        >
          ···
        </DropdownMenuTrigger>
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
          {canHistory && onHistory ? (
            <DropdownMenuItem onClick={() => onHistory(entry.id)}>
              History
            </DropdownMenuItem>
          ) : null}
          {canEdit || canClone || canHistory ? null : null}
          {canRemove && onDelete ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDelete(entry.id)}
              >
                Delete
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  function cells(entry: TimeEntryRow) {
    const time =
      entry.startedAt !== null && entry.endedAt !== null
        ? `${formatClock(entry.startedAt)}–${formatClock(entry.endedAt)}`
        : entry.startedAt !== null
          ? 'Running'
          : '—'
    const duration =
      entry.durationMinutes !== null
        ? formatMinutesToHMM(entry.durationMinutes)
        : '—'
    const byKey: Record<ColumnKey, React.ReactNode> = {
      date: entry.workDate,
      context: (
        <a
          href={`${detailBaseHref}/${entry.id}`}
          className="font-medium hover:underline"
        >
          {entry.contextLabel}
        </a>
      ),
      time,
      duration: <span className="tabular-nums">{duration}</span>,
      worker: entry.workerLabel,
      status: (
        <span className="flex items-center gap-2">
          <Badge variant={statusVariant(entry.approvalStatus)}>
            {entry.approvalStatus}
          </Badge>
          {entry.locked ? (
            <span className="text-muted-foreground text-xs">Locked</span>
          ) : null}
        </span>
      ),
    }
    return (
      <>
        {visible.map((column) => (
          <TableCell key={column.key}>{byKey[column.key]}</TableCell>
        ))}
        {extraColumns.map((column) => (
          <TableCell key={column.key}>{column.cell(entry)}</TableCell>
        ))}
        <TableCell className="w-12 text-right">{rowMenu(entry)}</TableCell>
      </>
    )
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex justify-end">
        <DropdownMenu>
          <DropdownMenuTrigger
          render={
            <Button type="button" variant="outline" size="sm" />
          }
        >
          Columns
        </DropdownMenuTrigger>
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

      {entries.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No time entries</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              {visible.map((column) => (
                <TableHead key={column.key}>{column.label}</TableHead>
              ))}
              {extraColumns.map((column) => (
                <TableHead key={column.key}>{column.header}</TableHead>
              ))}
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups
              ? groups.map(([key, rows]) => {
                  const subtotal = rows.reduce(
                    (sum, row) => sum + (row.durationMinutes ?? 0),
                    0
                  )
                  return [
                    <TableRow key={`group-${key}`}>
                      <TableCell
                        colSpan={
                          visible.length + extraColumns.length + 1
                        }
                        className="bg-muted/50 font-medium"
                      >
                        {key} · {formatMinutesToHMM(subtotal)}
                      </TableCell>
                    </TableRow>,
                    ...rows.map((entry) => (
                      <TableRow key={entry.id}>{cells(entry)}</TableRow>
                    )),
                  ]
                })
              : entries.map((entry) => (
                  <TableRow key={entry.id}>{cells(entry)}</TableRow>
                ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
