import Link from 'next/link'

import { formatDay } from '@/features/finance/format-money'
import type {
  CustomModuleRecord,
  CustomModuleStatus,
} from '@/features/custom-modules/types'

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
  const visibleColumns = columns.slice(0, 4)

  return (
    <Table>
      <TableCaption className="sr-only">Module records</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Title</TableHead>
          <TableHead>Status</TableHead>
          {visibleColumns.map((column) => (
            <TableHead key={column.fieldKey}>{column.label}</TableHead>
          ))}
          <TableHead>Updated</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {records.length === 0 ? (
          <TableRow>
            <TableCell colSpan={3 + visibleColumns.length} className="py-8">
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>{EMPTY_TITLE}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            </TableCell>
          </TableRow>
        ) : (
          records.map((record) => {
            const match = statuses?.find(
              (status) => status.key === record.statusKey
            )
            return (
              <TableRow key={record.id}>
                <TableCell>
                  <Link
                    className="text-fg focus-visible:outline-info text-small rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    href={recordHref(hrefBase, record.id)}
                  >
                    {record.title}
                  </Link>
                </TableCell>
                <TableCell>
                  <Badge variant="dot" tone={statusTone(match?.category)}>
                    {match?.label ?? record.statusKey}
                  </Badge>
                </TableCell>
                {visibleColumns.map((column) => (
                  <TableCell
                    key={column.fieldKey}
                    className="text-fg text-small"
                  >
                    {formatRecordValue(record.values[column.fieldKey])}
                  </TableCell>
                ))}
                <TableCell className="text-fg-muted text-caption whitespace-nowrap">
                  {formatDay(record.updatedAt)}
                </TableCell>
              </TableRow>
            )
          })
        )}
      </TableBody>
    </Table>
  )
}
