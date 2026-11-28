'use client'

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { formatMinutesToHMM } from '@/features/time/ui/duration'
import {
  DropdownMenu,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/components/dropdown-menu'

import { StatusChip, type StatusTone } from '@/design-system/data/status-dot'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { useTableDensity } from '@/design-system/data/table-density'
import { TableDensityToggle } from '@/design-system/data/table-density-toggle'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import {
  ProjectsMenuCheckboxItem,
  ProjectsMenuContent,
  ProjectsMenuItem,
} from '@/design-system/primitives/projects-menu'
import type { ProjectsTimeRow } from './time-entry-rows.js'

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
  const [density, setDensity] = useTableDensity('time-entries')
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
            <ProjectsButton
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Actions for ${entry.contextLabel}`}
            >
              <span aria-hidden="true">···</span>
            </ProjectsButton>
          }
        />
        <ProjectsMenuContent align="end">
          {canEdit && onEdit ? (
            <ProjectsMenuItem onClick={() => onEdit(entry.id)}>
              Edit
            </ProjectsMenuItem>
          ) : null}
          {canClone && onClone ? (
            <ProjectsMenuItem onClick={() => onClone(entry.id)}>
              Clone
            </ProjectsMenuItem>
          ) : null}
          {canRemove && onDelete ? (
            <>
              <DropdownMenuSeparator />
              <ProjectsMenuItem
                onClick={() => onDelete(entry.id)}
                className="text-bad focus:text-bad"
              >
                Delete
              </ProjectsMenuItem>
            </>
          ) : null}
        </ProjectsMenuContent>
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
            <StatusChip
              hideNormalOnPhone
              tone={statusTone(entry.approvalStatus)}
            >
              <span className="capitalize">{entry.approvalStatus}</span>
            </StatusChip>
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
          <td key={column.key}>{byKey[column.key]}</td>
        ))}
        <td className="w-12 text-right">{rowMenu(entry)}</td>
      </>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-end gap-2 px-4 pt-3">
        <TableDensityToggle value={density} onChange={setDensity} />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <ProjectsButton type="button" variant="secondary" size="sm">
                Columns
              </ProjectsButton>
            }
          />
          <ProjectsMenuContent align="end" aria-label="Column visibility">
            {ALL_COLUMNS.map((column) => (
              <ProjectsMenuCheckboxItem
                key={column.key}
                checked={!hidden.has(column.key)}
                onCheckedChange={(next) => toggleColumn(column.key, next)}
              >
                {column.label}
              </ProjectsMenuCheckboxItem>
            ))}
          </ProjectsMenuContent>
        </DropdownMenu>
      </div>

      <div className="ds-table-wrap min-w-0">
        <ProjectsTable
          caption="Time entries"
          density={density}
          columns={[
            ...visible.map((column) => ({
              key: column.key,
              header: column.label,
            })),
            { key: 'actions', header: '', ariaLabel: 'Actions' },
          ]}
        >
          {entries.length === 0 ? (
            <ProjectsTableEmpty
              colSpan={visible.length + 1}
              title="No time entries"
            />
          ) : (
            entries.map((entry) => <tr key={entry.id}>{cells(entry)}</tr>)
          )}
        </ProjectsTable>
      </div>
    </div>
  )
}
