'use client'

import type { ReactNode } from 'react'
import type { RowData } from '@tanstack/react-table'
import type {
  LegacyColumn,
  LegacyColumnDef,
} from '@tanstack/react-table/legacy'

import type { DataTableColumnMeta } from './data-table'
import { DataTableColumnHeader } from './data-table-column-header'

/** A column of a table that holds every row, so the browser can sort it. */
export type CompleteColumn<Row extends RowData> = {
  id: string
  label: string
  cell: (row: Row) => ReactNode
  /** What the column sorts by; without it the column does not sort. */
  value?: (row: Row) => string | number | null | undefined
  align?: 'right'
  cellClassName?: string
}

function Header<Row extends RowData>({
  column,
}: {
  column: LegacyColumn<Row, unknown>
}) {
  const { label, align } = column.columnDef.meta as DataTableColumnMeta
  return (
    <DataTableColumnHeader
      column={column}
      title={label ?? column.id}
      align={align}
    />
  )
}

/**
 * The columns of a `DataTable` with `sortingMode="client"`. Make them once,
 * outside the component, so a table that updates itself keeps its focus. Rows
 * without a value stay last in both directions.
 */
export const completeColumns = <Row extends RowData>(
  columns: readonly CompleteColumn<Row>[]
): LegacyColumnDef<Row, unknown>[] =>
  columns.map(({ id, label, cell, value, align, cellClassName }) => ({
    id,
    ...(value
      ? {
          accessorFn: (row: Row) => value(row) ?? undefined,
          sortUndefined: 'last' as const,
        }
      : {}),
    enableSorting: value !== undefined,
    meta: { label, align, cellClassName } satisfies DataTableColumnMeta,
    header: Header,
    cell: ({ row }: { row: { original: Row } }) => cell(row.original),
  }))
