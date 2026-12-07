'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'

import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import type { CycleStatus } from '@/types/planning'

export type CycleListRow = {
  id: string
  name: string
  href: string
  projectName: string | null
  status: CycleStatus
  dateRange: string
  progressLabel: string
}

const STATUS_TONE: Record<CycleStatus, StatusTone> = {
  active: 'info',
  upcoming: 'neutral',
  completed: 'positive',
}

const STATUS_LABEL: Record<CycleStatus, string> = {
  active: 'Active',
  upcoming: 'Upcoming',
  completed: 'Completed',
}

export function CycleListTable({
  rows,
  foldProject,
  foldStatus,
}: {
  rows: CycleListRow[]
  foldProject: boolean
  foldStatus: boolean
}) {
  const router = useRouter()

  const columns = useMemo<ColumnDef<CycleListRow, unknown>[]>(() => {
    const cols: ColumnDef<CycleListRow, unknown>[] = [
      {
        id: 'cycle',
        accessorKey: 'name',
        enableSorting: false,
        meta: { mobile: 'primary' } satisfies DataTableColumnMeta,
        header: 'Cycle',
        cell: ({ row }) => (
          <Link
            href={row.original.href}
            onClick={(event) => event.stopPropagation()}
            className="text-fg text-body focus-visible:outline-info block min-w-0 truncate rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {row.original.name}
          </Link>
        ),
      },
    ]

    if (!foldProject) {
      cols.push({
        id: 'project',
        accessorFn: (row) => row.projectName ?? '',
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-fg-body text-small',
        } satisfies DataTableColumnMeta,
        header: 'Project',
        cell: ({ row }) => row.original.projectName ?? '—',
      })
    }

    if (!foldStatus) {
      cols.push({
        id: 'status',
        accessorFn: (row) => STATUS_LABEL[row.status],
        enableSorting: false,
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: 'Status',
        cell: ({ row }) => {
          const cycle = row.original
          if (cycle.status === 'active') {
            return (
              <span className="text-fg-muted text-small">
                {STATUS_LABEL[cycle.status]}
              </span>
            )
          }
          return (
            <Badge tone={STATUS_TONE[cycle.status]}>
              {STATUS_LABEL[cycle.status]}
            </Badge>
          )
        },
      })
    }

    cols.push(
      {
        id: 'dates',
        accessorKey: 'dateRange',
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-fg-body text-small tabular-nums',
        } satisfies DataTableColumnMeta,
        header: 'Dates',
      },
      {
        id: 'progress',
        accessorKey: 'progressLabel',
        enableSorting: false,
        meta: {
          mobile: foldStatus ? 'trailing' : 'meta',
          cellClassName: 'text-fg-body text-small tabular-nums',
        } satisfies DataTableColumnMeta,
        header: 'Progress',
      }
    )

    return cols
  }, [foldProject, foldStatus])

  return (
    <DataTable
      columns={columns}
      data={rows}
      caption="Cycles"
      getRowId={(row) => row.id}
      onRowClick={(row) => router.push(row.href)}
      emptyState={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No cycles found.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      }
    />
  )
}
