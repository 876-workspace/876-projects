'use client'

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { formatMinutesToHMM } from '@/features/time/ui/duration'

import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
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
  const [hidden, setHidden] = useState<ReadonlySet<ColumnKey>>(new Set())
  const [density, setDensity] = useListDensity('time-entries')
  const visible = useMemo(
    () => ALL_COLUMNS.filter((column) => !hidden.has(column.key)),
    [hidden]
  )

  function toggleColumn(key: ColumnKey, next: boolean) {
    setHidden((prev) => {
      const copy = new Set(prev)
      if (next) copy.delete(key)
      else copy.add(key)
      return copy
    })
  }

  function rowMenu(entry: ProjectsTimeRow) {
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
  }

  function cells(entry: ProjectsTimeRow) {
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
    const byKey: Record<ColumnKey, ReactNode> = {
      date: entry.workDate,
      context: (
        <Link
          href={`${detailBaseHref}/${entry.id}`}
          className="focus-visible:outline-info text-fg rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {entry.contextLabel}
        </Link>
      ),
      time,
      duration: <span className="tabular-nums">{duration}</span>,
      worker: entry.workerLabel,
      status: (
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
      ),
    }
    return (
      <>
        {visible.map((column) => (
          <TableCell key={column.key}>{byKey[column.key]}</TableCell>
        ))}
        <TableCell className="w-12 text-right">{rowMenu(entry)}</TableCell>
      </>
    )
  }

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

      <Table density={density}>
        <TableCaption className="sr-only">Time entries</TableCaption>
        <TableHeader>
          <TableRow>
            {visible.map((column) => (
              <TableHead key={column.key}>{column.label}</TableHead>
            ))}
            <TableHead aria-label="Actions" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.length === 0 ? (
            <TableRow>
              <TableCell colSpan={visible.length + 1} className="py-8">
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No time entries</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : (
            entries.map((entry) => (
              <TableRow key={entry.id}>{cells(entry)}</TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}
