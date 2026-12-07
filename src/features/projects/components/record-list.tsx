'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'

import { formatDay } from '@/features/finance/format-money'
import type {
  CustomModuleRecord,
  CustomModuleStatus,
} from '@/features/custom-modules/types'

import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'

export type ProjectsRecordListColumn = {
  fieldKey: string
  label: string
}

const EMPTY_TITLE = 'No records yet'
const EMPTY_CELL = '—'

function recordHref(hrefBase: string, recordId: string): string {
  return `${hrefBase.replace(/\/$/, '')}/${encodeURIComponent(recordId)}`
}

export function formatRecordValue(
  value: string | string[] | number | boolean | null | undefined
): string {
  if (value === null || value === undefined) return EMPTY_CELL
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') return String(value)
  if (Array.isArray(value)) {
    return value.length === 0 ? EMPTY_CELL : value.join(', ')
  }
  return value === '' ? EMPTY_CELL : value
}

function statusTone(category: CustomModuleStatus['category'] | undefined) {
  if (category === 'done') return 'positive' as const
  if (category === 'in-progress') return 'warning' as const
  return 'neutral' as const
}

/** Projects-owned custom-module record list: one quiet responsive table. */
export function ProjectsRecordList({
  records,
  statuses,
  columns = [],
  hrefBase,
}: {
  records: readonly CustomModuleRecord[]
  statuses?: readonly CustomModuleStatus[]
  columns?: readonly ProjectsRecordListColumn[]
  hrefBase: string
}) {
  const router = useRouter()

  const tableColumns = useMemo<ColumnDef<CustomModuleRecord, unknown>[]>(() => {
    const visibleColumns = columns.slice(0, 4)
    return [
      {
        id: 'title',
        accessorKey: 'title',
        enableSorting: false,
        meta: { mobile: 'primary' } satisfies DataTableColumnMeta,
        header: 'Title',
        cell: ({ row }) => {
          const record = row.original
          return (
            <Link
              className="text-fg focus-visible:outline-info text-small rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              href={recordHref(hrefBase, record.id)}
              onClick={(event) => event.stopPropagation()}
            >
              {record.title}
            </Link>
          )
        },
      },
      {
        id: 'status',
        accessorFn: (record) => {
          const match = statuses?.find(
            (status) => status.key === record.statusKey
          )
          return match?.label ?? record.statusKey
        },
        enableSorting: false,
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: 'Status',
        cell: ({ row }) => {
          const record = row.original
          const match = statuses?.find(
            (status) => status.key === record.statusKey
          )
          return (
            <Badge variant="dot" tone={statusTone(match?.category)}>
              {match?.label ?? record.statusKey}
            </Badge>
          )
        },
      },
      ...visibleColumns.map(
        (column, index): ColumnDef<CustomModuleRecord, unknown> => ({
          id: `field:${column.fieldKey}`,
          accessorFn: (record) => {
            const formatted = formatRecordValue(record.values[column.fieldKey])
            return formatted === EMPTY_CELL ? '' : formatted
          },
          enableSorting: false,
          meta: {
            mobile: index === 0 ? 'meta' : 'hidden',
            cellClassName: 'text-fg text-small',
          } satisfies DataTableColumnMeta,
          header: column.label,
          cell: ({ row }) =>
            formatRecordValue(row.original.values[column.fieldKey]),
        })
      ),
      {
        id: 'updated',
        accessorFn: (record) => formatDay(record.updatedAt),
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-fg-muted text-caption whitespace-nowrap',
        } satisfies DataTableColumnMeta,
        header: 'Updated',
      },
    ]
  }, [columns, hrefBase, statuses])

  return (
    <DataTable
      columns={tableColumns}
      data={records as CustomModuleRecord[]}
      caption="Module records"
      getRowId={(record) => record.id}
      onRowClick={(record) => router.push(recordHref(hrefBase, record.id))}
      emptyState={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{EMPTY_TITLE}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      }
    />
  )
}
